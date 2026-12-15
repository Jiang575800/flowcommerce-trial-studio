"""本地模拟 GitHub 响应。测试不需要凭据，也不发起网络请求。"""
import io
import os
from pathlib import Path
import unittest
from unittest.mock import mock_open, patch
from urllib.error import HTTPError

import merge

HEAD, BASE = "1" * 40, "2" * 40
OWNER = {"id": 1, "type": "User", "login": "owner"}


class WorkflowInputs(unittest.TestCase):
    def test_main_sha_is_a_separate_dispatch_input(self):
        workflow = Path(__file__).resolve().parents[1] / "workflows" / "flowcommerce.yml"
        text = workflow.read_text(encoding="utf-8")
        dispatch = text.split("  workflow_dispatch:\n    inputs:\n", 1)[1].split("\n\n", 1)[0]
        self.assertRegex(dispatch, r"(?m)^      dry_run:$")
        self.assertRegex(dispatch, r"(?m)^      main_sha:$")
        self.assertIn("MAIN_ONLY_SHA: ${{ inputs.main_sha }}", text)


class TestMerge(unittest.TestCase):
    def setUp(self):
        self.pr = {
            "head": {"repo": {"full_name": merge.REPO}, "sha": HEAD},
            "base": {"ref": "main", "sha": BASE}, "user": OWNER,
            "state": "open", "draft": False, "mergeable": True, "mergeable_state": "clean",
            "changed_files": 1,
        }
        self.files = [{"filename": "studio/app.mjs"}]
        self.reviews = []
        self.status = {"total_count": 0, "state": "pending"}
        self.checks = []
        self.puts = []
        self.refreshed = None
        self.enterContext(patch.object(merge, "api", side_effect=self.fake_api))
        self.enterContext(patch.dict(os.environ, GITHUB_REPOSITORY=merge.REPO,
                                    GITHUB_OUTPUT="unused", DRY_RUN="false", MAIN_ONLY_SHA=""))
        self.out = self.enterContext(patch("builtins.open", mock_open()))
        self.log = self.enterContext(patch("sys.stdout", new_callable=io.StringIO))

    def fake_api(self, path, body=None):
        endpoint = path.split("?")[0]
        if body is not None:
            self.puts.append((endpoint, body))
            return {"merged": True}
        if endpoint == "pulls":
            return [{"number": 7, "title": "::error::不可信文本"}]
        if endpoint == "pulls/7":
            result = self.pr
            if self.refreshed:
                self.pr = self.refreshed
            return result
        return {
            "pulls/7/files": self.files,
            "pulls/7/reviews": self.reviews,
            "collaborators/owner/permission": {"permission": "admin"},
            "collaborators/guest/permission": {"permission": "read"},
            f"commits/{HEAD}/status": self.status,
            f"commits/{HEAD}/check-runs": {"check_runs": self.checks},
            "git/ref/heads/main": {"object": {"sha": BASE}},
        }[endpoint]

    def test_merge_and_outputs(self):
        merge.main()
        self.assertEqual(self.puts, [("pulls/7/merge", {"sha": HEAD, "merge_method": "merge"})])
        self.out().write.assert_any_call("merged=7")
        self.out().write.assert_any_call(f"sha={BASE}")
        self.assertNotIn("::error::", self.log.getvalue())

    def test_dry_run_defaults_to_read_only(self):
        del os.environ["DRY_RUN"]
        merge.main()
        self.assertFalse(self.puts)
        self.out().write.assert_any_call("merged=")
        self.out().write.assert_any_call(f"sha={BASE}")

    def test_main_only_does_not_list_or_merge_prs(self):
        for dry_run in ("true", "false"):
            with self.subTest(dry_run=dry_run), patch.dict(os.environ, MAIN_ONLY_SHA=BASE, DRY_RUN=dry_run):
                merge.api.reset_mock()
                self.out().write.reset_mock()
                merge.main()
                merge.api.assert_called_once_with("git/ref/heads/main")
                self.out().write.assert_any_call(f"sha={BASE}")
                self.out().write.assert_any_call("merged=")
        self.assertFalse(self.puts)

    def test_main_only_rejects_other_or_malformed_commit_before_any_merge(self):
        for expected in (HEAD, BASE[:7], " ", "main", BASE + "\n"):
            with self.subTest(expected=expected), patch.dict(os.environ, MAIN_ONLY_SHA=expected):
                with self.assertRaises(ValueError):
                    merge.main()
        self.assertFalse(self.puts)
        self.out().write.assert_not_called()

    def test_blocked_pr(self):
        for changes in ({"draft": True}, {"mergeable": False}, {"mergeable": None},
                        {"mergeable_state": "blocked"}, {"state": "closed"},
                        {"base": {"ref": "other"}}, {"changed_files": 3001}):
            with self.subTest(**changes), patch.dict(self.pr, changes):
                self.assertTrue(merge.evaluate(7, False))
        self.assertFalse(self.puts)

    def test_incomplete_paths_and_rename(self):
        for files in ([], [{"filename": ".github/workflows/release.yml"}],
                      [{"filename": "ok", "previous_filename": "Dockerfile"}]):
            self.files = files
            self.assertTrue(merge.evaluate(7, False))
        self.assertFalse(self.puts)

    def test_approval_bound_to_fork_head_and_reviewer_permission(self):
        self.pr["head"]["repo"]["full_name"] = "guest/fork"
        self.assertTrue(merge.evaluate(7, False))
        review = {"state": "APPROVED", "commit_id": BASE, "user": OWNER}
        self.reviews.append(review)
        self.assertTrue(merge.evaluate(7, False))
        review.update(commit_id=HEAD, user=dict(OWNER, login="guest"))
        self.assertTrue(merge.evaluate(7, False))
        review.update(user=OWNER)
        self.assertIsNone(merge.evaluate(7, False))
        self.assertEqual(len(self.puts), 1)

    def test_changes_requested_survives_comments(self):
        self.reviews = [{"user": OWNER, "state": "CHANGES_REQUESTED"},
                        {"user": OWNER, "state": "COMMENTED"}]
        self.assertTrue(merge.evaluate(7, False))
        self.assertFalse(self.puts)

    def test_checks_and_statuses(self):
        for state in ("pending", "failure"):
            self.status = {"total_count": 1, "state": state}
            self.assertTrue(merge.evaluate(7, False))
        self.status["state"] = "success"
        for state, result in (("in_progress", None), ("completed", "failure")):
            self.checks = [{"status": state, "conclusion": result}]
            self.assertTrue(merge.evaluate(7, False))
        self.assertFalse(self.puts)

    def test_head_changed(self):
        self.refreshed = dict(self.pr, head={"sha": "3" * 40})
        self.assertTrue(merge.evaluate(7, False))
        self.assertFalse(self.puts)

    def test_github_refusal_is_not_a_merge(self):
        def conflict(path, body=None):
            if body:
                raise HTTPError("", 409, "冲突", {}, None)
            return self.fake_api(path)
        merge.api.side_effect = conflict
        merge.main()
        self.out().write.assert_any_call("merged=")

    def test_multiple_pages(self):
        merge.api.side_effect = [list(range(100)), [100]]
        self.assertEqual(list(merge.pages("pulls?base=main")), list(range(101)))
        merge.api.assert_called_with("pulls?base=main&per_page=100&page=2")
