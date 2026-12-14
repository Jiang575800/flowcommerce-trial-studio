"""模拟 GitHub 与云托管状态，测试不会联网或更改现网。"""
import io
import os
import unittest
from unittest.mock import Mock, patch

import plan
import publish

BASE, HEAD, OTHER = "a" * 40, "b" * 40, "c" * 40


class ReleasePlan(unittest.TestCase):
    @patch.dict(os.environ, DRY_RUN="false", MERGED="")
    @patch.object(plan, "pages")
    def test_trigger_and_retry(self, history):
        self.assertFalse(plan.needs_test(BASE, BASE))
        with patch.dict(os.environ, DRY_RUN="true"):
            self.assertTrue(plan.needs_test(BASE, BASE))
        with patch.dict(os.environ, MERGED="7,8"):
            self.assertTrue(plan.needs_test(BASE, HEAD))
        history.assert_not_called()
        history.return_value = [{"parents": [BASE]}]
        self.assertFalse(plan.needs_test(BASE, HEAD))
        history.return_value.append({"parents": [BASE, OTHER]})
        self.assertTrue(plan.needs_test(BASE, HEAD))

    @patch.object(publish, "api")
    def test_older_marker_only_allows_non_runtime_diffs(self, api):
        marker = {"sha": OTHER}
        api.return_value = {"status": "ahead", "files": [{"filename": "docs/说明.md"}]}
        self.assertTrue(publish.matches_base(marker, BASE))
        api.return_value["files"][0]["previous_filename"] = "studio/app.js"
        self.assertFalse(publish.matches_base(marker, BASE))
        api.return_value = {"status": "diverged", "files": []}
        self.assertFalse(publish.matches_base(marker, BASE))


class Deploy(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch("sys.stdout", new_callable=io.StringIO))
        self.enterContext(patch("publish.time.sleep"))
        self.enterContext(patch("publish.confirm_main"))
        self.prepare = self.enterContext(patch("publish.prepare", return_value=True))
        self.site = self.enterContext(patch("publish.check_site"))
        self.marker = self.enterContext(patch("publish.read_marker", return_value={"sha": BASE}))
        self.access = ["PUBLIC", "VPC"]
        self.config = {"OpenAccessTypes": self.access, "Port": 8080}
        self.cloud = Mock()
        self.cloud.current.return_value = ("old", "old-image", self.config)
        self.cloud.cloudrun.side_effect = self.command

    def command(self, action, *args, **options):
        if action == "deploy":
            self.cloud.current.return_value = ("new", "new-image", self.config)
            self.marker.return_value = self.prepare.call_args.args[-1]
        elif (action, args[0]) == ("version", "rollback"):
            self.cloud.current.return_value = ("old", "old-image", self.config)
            self.marker.return_value = {"sha": BASE}
        else:
            self.fail("意外的云托管命令")

    def test_dry_run(self):
        publish.deploy(self.cloud, BASE, HEAD, dry_run=True)
        self.prepare.assert_called_once()
        self.cloud.cloudrun.assert_not_called()

    def test_already_online(self):
        self.marker.return_value = {"sha": HEAD}
        publish.deploy(self.cloud, BASE, HEAD, dry_run=False)
        self.site.assert_called_with(HEAD)
        self.cloud.cloudrun.assert_not_called()

    def test_access_and_runtime_config(self):
        publish.deploy(self.cloud, BASE, HEAD, dry_run=False)
        self.cloud.cloudrun.assert_called_once()
        args = self.cloud.cloudrun.call_args.args
        self.assertEqual(args[args.index("--open-access-types") + 1], "PUBLIC,VPC")
        self.assertNotIn("--env-params", args)
        self.site.assert_called_with(HEAD)

    def test_unknown_access_stops_deployment(self):
        self.access.append("UNKNOWN")
        with self.assertRaises(RuntimeError):
            publish.deploy(self.cloud, BASE, HEAD, dry_run=False)
        self.cloud.cloudrun.assert_not_called()

    def test_revert_our_failed_release_and_recheck(self):
        def verify(sha=None):
            if sha == HEAD:
                raise RuntimeError("模拟验收失败")
        self.site.side_effect = verify
        with self.assertRaisesRegex(RuntimeError, "模拟验收失败"):
            publish.deploy(self.cloud, BASE, HEAD, dry_run=False)
        self.cloud.cloudrun.assert_called_with("version", "rollback", "--current-version-name",
                                               "new", "--rollback-version-name", "old", "--force")
        self.site.assert_called_with()

    def test_never_revert_other_run_with_same_sha(self):
        self.marker.side_effect = lambda: {"sha": BASE} if not self.cloud.cloudrun.called else {
            "sha": HEAD, "run": "other-run"}
        with self.assertRaises(RuntimeError):
            publish.deploy(self.cloud, BASE, HEAD, dry_run=False)
        self.cloud.cloudrun.assert_called_once()
        self.assertEqual(self.cloud.cloudrun.call_args.args[0], "deploy")
