"""上次验收通过的版本是重试起点。直接推送不单独触发发布。"""
import os
import re

from merge import api, pages

PUBLISHED = "git/ref/heads/codex/flowcommerce-published"


def needs_test(base, head):
    if os.environ["DRY_RUN"] == "true" or os.environ.get("MERGED"):
        return True
    if head == base:
        return False
    # 合并 API 固定生成双亲提交。失败、取消后，下一轮仍能从 Git 历史找回它。
    for commit in pages(f"compare/{base}...{head}", "commits"):
        if len(commit["parents"]) > 1:
            return True
    return False


if __name__ == "__main__":
    base, head = api(PUBLISHED)["object"]["sha"], os.environ["HEAD_SHA"]
    if not all(re.fullmatch("[a-f0-9]{40}", x) for x in (base, head)):
        raise SystemExit("版本记录异常")
    run = needs_test(base, head)
    print(f"上次发布 {base[:10]}，当前主线 {head[:10]}。", "进入测试。" if run else "没有待发布的合并。")
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
        print(f"base={base}", file=f)
        print(f"run={str(run).lower()}", file=f)
