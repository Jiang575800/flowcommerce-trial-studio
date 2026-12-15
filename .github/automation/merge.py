"""只在主分支工作流中使用 GitHub 的合并接口，不检出或运行 PR 代码。"""
import json
import os
import re
import sys
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

REPO = "Jiang575800/flowcommerce-trial-studio"
SENSITIVE = re.compile(
    r"(^|/)(\.github|\.gitmodules|\.gitattributes|\.npmrc|\.env|CODEOWNERS|Dockerfile|"
    r"\.dockerignore|docker-compose|cloudbaserc|\.cloudbase|deploy|ci)([./_-]|$)", re.I
)


def api(path, body=None):
    request = Request(
        f"https://api.github.com/repos/{REPO}/{path}",
        headers={"Authorization": f"Bearer {os.environ['GH_TOKEN']}",
                 "Accept": "application/vnd.github+json"},
        method="GET" if body is None else "PUT",
        data=None if body is None else json.dumps(body).encode(),
    )
    if body is not None:
        request.add_header("Content-Type", "application/json")
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def pages(path, field=None):
    join = "&" if "?" in path else "?"
    page = 1
    while True:
        result = api(f"{path}{join}per_page=100&page={page}")
        rows = result[field] if field else result
        yield from rows
        if len(rows) < 100:
            break
        page += 1


def writer(user):
    if not user or user.get("type") != "User":
        return False
    login = quote(user["login"], safe="")
    try:
        permission = api(f"collaborators/{login}/permission")["permission"]
    except HTTPError as exc:
        if exc.code == 404:
            return False
        raise
    return permission in {"admin", "maintain", "write"}


def ready(pr):
    return (pr["base"]["ref"] == "main" and pr["state"] == "open" and not pr["draft"]
            and pr["mergeable"] is True and pr["mergeable_state"] == "clean")


def evaluate(number, dry_run):
    path = f"pulls/{number}"
    pr = api(path)
    if not ready(pr):
        return "草稿、分支不符、冲突或合并条件尚未满足"
    sha = pr["head"]["sha"]
    if not 0 < pr["changed_files"] <= 3000:
        return "文件数量超出可核对范围，需人工合并"
    files = list(pages(f"{path}/files"))
    if len(files) != pr["changed_files"] or any(
        SENSITIVE.search(name) for f in files for name in (f["filename"], f.get("previous_filename", ""))
    ):
        return "涉及敏感路径或文件清单不完整，需人工合并"

    latest = {}
    for review in pages(f"{path}/reviews"):
        if review["state"] in {"APPROVED", "CHANGES_REQUESTED", "DISMISSED"}:
            latest[(review["user"] or {}).get("id")] = review
    if any(r["state"] == "CHANGES_REQUESTED" for r in latest.values()):
        return "仍有要求修改的审查"
    source = pr["head"]["repo"] or {}
    trusted = source.get("full_name") == REPO and writer(pr["user"])
    if not trusted and not any(
        r["state"] == "APPROVED" and r["commit_id"] == sha and writer(r["user"])
        for r in latest.values()
    ):
        return "等待有写权限的维护者批准当前提交"

    # 没有传统状态的提交也会显示 pending，须同时判断 total_count。
    status = api(f"commits/{sha}/status")
    if status["total_count"] and status["state"] != "success":
        return "提交状态未通过"
    checks = pages(f"commits/{sha}/check-runs?filter=latest", "check_runs")
    if any(c["status"] != "completed" or c["conclusion"] not in {"success", "neutral", "skipped"}
           for c in checks):
        return "检查未通过或未结束"

    current = api(path)
    if not ready(current) or current["head"]["sha"] != sha or current["base"]["sha"] != pr["base"]["sha"]:
        return "核对期间分支已变化，下轮重查"
    if dry_run:
        return "演练通过，未合并"
    try:
        result = api(f"{path}/merge", {"sha": sha, "merge_method": "merge"})
    except HTTPError as exc:
        if exc.code in {405, 409}:
            return "GitHub 拒绝合并，下轮重查"
        raise
    if not result["merged"]:
        return "未合并，下轮重查"
    return None


def main():
    if os.environ["GITHUB_REPOSITORY"] != REPO:
        raise ValueError("仓库不符")
    dry_run = os.getenv("DRY_RUN", "true").lower() != "false"
    main_only = os.getenv("MAIN_ONLY_SHA", "")
    merged = []
    try:
        if main_only:
            print("仅核对当前 main，跳过全部 PR")
            return
        # 先收齐各页，避免合并导致后续页的开放 PR 向前移动。
        numbers = [int(p["number"]) for p in pages("pulls?state=open&base=main&sort=created&direction=asc")]
        print(f"面向 main 的开放 PR 共 {len(numbers)} 个")
        for number in numbers:
            reason = evaluate(number, dry_run)
            if reason is None:
                merged.append(number)
            print(f"PR #{number} {reason or '已合并'}")
    finally:
        sha = api("git/ref/heads/main")["object"]["sha"]
        if not re.fullmatch("[0-9a-f]{40}", sha):
            raise ValueError("主分支提交格式异常")
        if main_only and main_only != sha:
            raise ValueError("指定提交与当前 main 不一致，停止发布")
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            print(f"sha={sha}", file=output)
            print("merged=" + ",".join(map(str, merged)), file=output)


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        sys.exit(f"GitHub 请求失败，HTTP {error.code}")
    except (OSError, KeyError, ValueError, TypeError):
        sys.exit("无法核对 GitHub 结果或运行环境，本轮停止")
