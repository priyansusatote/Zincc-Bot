import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import offline_release as release


class OfflineInstallTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.bundle = Path(tmp.name) / "bundle"
        self.bundle.mkdir()
        self.installation = Path(tmp.name) / "install"
        for name in release.FILES:
            (self.bundle / name).write_bytes(name.encode())
        manifest = {"format": 1, "app": "app:test", "images": {"app:test": "test-image"},
                    "files": {name: release.digest(self.bundle/name) for name in release.FILES}}
        payload = self.bundle / "release.json"
        payload.write_text(json.dumps(manifest))
        self.digest = release.digest(payload)

    @patch("offline_release.docker")
    def test_corrupt_payload_rejected_before_docker_or_secret_creation(self, docker):
        (self.bundle / "compose.yaml").write_text("changed")
        with self.assertRaisesRegex(ValueError, "Corrupt"):
            release.load(self.bundle, self.digest, self.installation)
        docker.assert_not_called()
        self.assertFalse(self.installation.exists())

    @patch("offline_release.docker", return_value="test-image")
    def test_existing_secrets_survive_upgrade_and_bundle_stays_transferable(self, docker):
        self.installation.mkdir()
        (self.installation / ".env").write_text("existing")
        release.load(self.bundle, self.digest, self.installation)
        self.assertEqual((self.installation / ".env").read_text(), "existing")
        self.assertFalse((self.bundle / ".env").exists())
        self.assertIn("app:test", (self.installation / "image.env").read_text())

    @patch("offline_release.docker")
    def test_rejects_untrusted_manifest_and_secrets_inside_bundle(self, docker):
        with self.assertRaisesRegex(ValueError, "trusted"):
            release.load(self.bundle, "wrong-digest", self.installation)
        with self.assertRaisesRegex(ValueError, "outside"):
            release.load(self.bundle, self.digest, self.bundle / "installation")
        docker.assert_not_called()
