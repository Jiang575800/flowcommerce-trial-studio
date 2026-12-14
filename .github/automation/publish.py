"""独立的发布任务。代码从已测试的 Git 对象读取，禁止运行应用中的部署脚本。"""
import hashlib
import json
import os
import re
import secrets
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from merge import api
from plan import PUBLISHED

SITE = "https://flowcommerce-demo-361156-4-1394722350.sh.run.tcloudbase.com"
SERVICE = "flowcommerce-demo"
MARKER = "studio/flowcommerce-release.json"
ROOT_FILES = {"local.mjs", "routes.js", "index.html", "package.json", "package-lock.json",
              "00-START-HERE.html", "商品视频索引.html"}
RUNTIME = {"server", "frontend", "static-demo", "studio", "data", "guided", "商品视频", "成片与分镜"}
LOGIN = """const cli = process.argv[1];
process.argv = [process.execPath, cli, 'login', '--cloudbase-api-key',
  require('node:fs').readFileSync(0,'utf8'), '-e', process.env.CLOUDBASE_ENV_ID,
  '-r','ap-shanghai','--json'];
require(cli);"""


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def git(*args):
    return subprocess.check_output(["git", *args], timeout=180)


def runtime(path):
    parts = path.split("/")
    require(not any(p.startswith(".") or not p for p in parts)
            and not re.search(r"[\\\x00-\x1f]", path) and path != MARKER,
            "发布路径异常或占用了版本标记")
    if parts[0] in {"docs", "tests", "scripts", "对接", "归档"} or path.endswith((".md", ".test.mjs")):
        return False
    require(parts[0] in RUNTIME or path in ROOT_FILES or path == "build.mjs", "发现未配置的运行目录，请核对")
    require(not path.lower().endswith((".pem", ".key", ".p12", ".pfx")), "不允许打包凭据")
    return path != "build.mjs"


def included(p):
    return bool(p and not p.startswith((".github/", ".openai/"))
                and p not in {".gitignore", ".env.example", ".gitattributes"} and runtime(p))


def matches_base(online, base):
    if not online or online.get("sha") == base:
        return True
    # 只有文档或测试变动时，发布分支可比镜像中的标记更新。
    sha = online.get("sha", "")
    if not re.fullmatch("[a-f0-9]{40}", sha):
        return False
    delta = api(f"compare/{sha}...{base}")
    return (delta["status"] == "ahead" and len(delta["files"]) < 300 and
            not any(included(x) for f in delta["files"] for x in (f["filename"], f.get("previous_filename", ""))))


def prepare(directory, base, sha, image, marker):
    require(re.fullmatch(r"ccr\.ccs\.tencentyun\.com/[\w.-]+/[\w.-]+_flowcommerce-demo:[\w.-]+", image),
            "无法核实现网基础镜像")
    changed = git("diff", "--no-renames", "--name-only", "-z", base, sha).decode().split("\0")
    changes = {p for p in changed if included(p)}
    deps = bool(changes & {"package.json", "package-lock.json"})
    if deps:
        changes.update(["package.json", "package-lock.json"])
    docker = ["FROM " + image, f'LABEL org.opencontainers.image.revision="{sha}"']
    tree = {}
    for entry in git("ls-tree", "-r", "-z", sha).split(b"\0"):
        if entry:
            meta, name = entry.decode().split("\t", 1)
            tree[name] = meta.split()
    deleted = []
    release = directory / "release"
    for name in sorted(changes):
        if name not in tree:
            require(name not in ROOT_FILES and not any(x.startswith(name + "/") for x in tree),
                    "删除关键入口或路径类型发生变化，停止自动部署")
            deleted.append("/app/" + name)
            continue
        mode, kind, blob = tree[name]
        require(mode in {"100644", "100755"} and kind == "blob", "拒绝发布符号链接和子模块")
        out = release / name
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(git("cat-file", "blob", blob))
        out.chmod(int(mode[-3:], 8))
    (release / "studio").mkdir(parents=True, exist_ok=True)
    (release / MARKER).write_text(json.dumps(marker), encoding="utf-8")
    if deleted:
        docker.append("RUN " + json.dumps(["rm", "-f", "--", *deleted], ensure_ascii=False))
    docker.append("COPY release/ /app/")
    if deps:
        docker.append("RUN cd /app && npm ci --omit=dev --ignore-scripts --no-fund --no-audit")
    (directory / "Dockerfile").write_text("\n".join(docker) + "\n", encoding="utf-8")
    (directory / "cloudbaserc.json").write_text(json.dumps({
        "envId": os.environ["CLOUDBASE_ENV_ID"], "cloudrun": {"name": SERVICE}
    }), encoding="utf-8")
    print(f"运行时文件变动 {len(changes)} 个，含删除 {len(deleted)} 个")
    return bool(changes)


class Cloud:
    def __init__(self, root, key):
        self.cli = str((Path(os.environ["RUNNER_TEMP"]) / "cloud-cli/node_modules/.bin/tcb").resolve())
        self.env_id = os.environ["CLOUDBASE_ENV_ID"]
        self.context = root / "context"
        self.context.mkdir()
        self.env = dict(PATH=os.environ["PATH"], HOME=str(root), XDG_CONFIG_HOME=str(root / ".config"),
                        CLOUDBASE_ENV_ID=self.env_id, LANG="C.UTF-8", CI="true", TCB_NO_BROWSER="1")
        require(key and self.env_id, "缺少部署环境配置")
        self.run(["node", "-e", LOGIN, self.cli], key=key)

    def run(self, args, *, key=None, timeout=75):
        p = subprocess.run(args, cwd=self.context, env=self.env, input=key, text=True,
                           capture_output=True, timeout=timeout)
        # CLI 输出可能包含环境变量、临时凭证或上传签名，永不原样输出。
        try:
            obj = json.loads(p.stdout)
        except ValueError:
            obj = {}
        if p.returncode or "error" in obj:
            err = obj.get("error", {})
            code = str(err.get("code", "")) if isinstance(err, dict) else ""
            safe = code if re.fullmatch(r"[a-zA-Z_.]{1,50}", code) else str(p.returncode)
            raise RuntimeError("云托管命令失败，错误码 " + safe)
        return obj.get("data") or obj

    def cloudrun(self, *args, timeout=75):
        return self.run([self.cli, "cloudrun", *args, "-e", self.env_id, "-s", SERVICE, "--json"],
                        timeout=timeout)

    def current(self):
        data = self.cloudrun("detail")
        base, config = data["BaseInfo"], data["ServerConfig"]
        require(base["ServerName"] == SERVICE and base["DefaultDomainName"].rstrip("/") == SITE
                and base["Status"] == "normal" and str(config["Port"]) == "8080",
                "目标服务、端口或运行状态不符，暂停发布")
        active, = [r for r in data["OnlineVersionInfos"] if int(r["FlowRatio"]) == 100]
        return active["VersionName"], active["ImageUrl"], config


def get(path, limit):
    req = Request(SITE + path, headers={"Cache-Control": "no-cache", "Accept-Encoding": "identity"})
    with urlopen(req, timeout=25) as res:
        require(res.status == 200 and res.url == req.full_url, "公网响应异常")
        return res.read(limit)


def read_marker():
    try:
        return json.loads(get("/" + MARKER, 2048))
    except HTTPError as exc:
        if exc.code == 404:
            return {}
        raise


def check_site(sha=None):
    require(get("/healthz", 128).strip() == b"ready", "网关未就绪")
    require(b"window.FCStaticDemo=true" in get("/", 1024 * 1024), "首页缺少工作台标记")
    if sha:
        actual = get("/static-demo/app.mjs", 16 * 1024 * 1024)
        require(hashlib.sha256(actual).digest() == hashlib.sha256(git("show", sha + ":static-demo/app.mjs")).digest(),
                "公网工作台脚本与目标版本不一致")


def retry(check, attempts=4):
    for n in range(attempts):
        try:
            return check()
        except (OSError, RuntimeError, ValueError, KeyError):
            if n + 1 == attempts:
                raise
            time.sleep(8)


def confirm_main(base, sha):
    require(api("git/ref/heads/main")["object"]["sha"] == sha and api(PUBLISHED)["object"]["sha"] == base,
            "主线或发布记录已变化，等待重新测试")


def deploy(cloud, base, sha, dry_run):
    previous, image, config = retry(cloud.current)
    marker = {"sha": sha, "run": secrets.token_hex(16)}
    changed = prepare(cloud.context, base, sha, image, marker)
    confirm_main(base, sha)
    online = retry(read_marker)
    retry(check_site)
    print(f"当前版本 {previous}，流量 100%，公网可访问")
    if online.get("sha") == sha or (not changed and matches_base(online, base)):
        retry(lambda: check_site(sha))
        print("线上已包含目标运行文件，无需重复部署")
        return
    if dry_run:
        print("已验证部署身份与发布包，演练不更新服务")
        return
    require(matches_base(online, base), "云端版本标记与发布记录不一致，请核对")
    access = config["OpenAccessTypes"]
    require(access and all(x in {"OA", "PUBLIC", "MINIAPP", "VPC"} for x in access), "未知访问配置")
    require(cloud.current() == (previous, image, config), "在线服务已变化，停止发布")
    confirm_main(base, sha)
    # 省略 --env-params，沿用全部线上变量。超时后不重复提交，下一轮先核实标记。
    cloud.cloudrun("deploy", "--source", ".", "--port", "8080", "--open-access-types",
                   ",".join(access), "--force", "--yes", "--wait", timeout=1050)

    def verify():
        new, _, after = cloud.current()
        require(new != previous and read_marker() == marker, "新版本暂未接管流量")
        for key in ("EnvParams", "VolumesConf", "Port"):
            require(config.get(key) == after.get(key), "运行配置发生变化")
        check_site(sha)
        print(f"已验收 {sha[:10]}，版本 {new}，流量 100%")

    try:
        retry(verify, 6)
    except Exception:
        # 只回退本轮可明确识别的新版本，不覆盖他人并行发布。
        current = cloud.current()[0]
        if current != previous and read_marker() == marker:
            cloud.cloudrun("version", "rollback", "--current-version-name", current,
                           "--rollback-version-name", previous, "--force")
            def restored():
                require(cloud.current()[0] == previous, "等待回滚")
                check_site()
            retry(restored, 20)
            print("已恢复并验证上一版本")
        raise


if __name__ == "__main__":
    key = os.environ.pop("CLOUDBASE_API_KEY")
    base, sha = os.environ["BASE"], os.environ["HEAD_SHA"]
    require(all(re.fullmatch("[a-f0-9]{40}", s) for s in (base, sha)), "版本格式错误")
    with tempfile.TemporaryDirectory() as folder:
        deploy(Cloud(Path(folder), key), base, sha, os.environ.get("DRY_RUN") != "false")
