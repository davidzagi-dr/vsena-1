"""Run with python3 tools/test_prepare_preview.py from the repository root."""
import io
import json
import runpy
import tempfile
import unittest
import zipfile
from pathlib import Path

module = runpy.run_path(str(Path(__file__).with_name("prepare-preview.py")))
prepare, digest, mobile = (module[k] for k in ("prepare", "digest", "mobile"))


def pack(files):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    return out.getvalue()


class Preview(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.plan = self.root / "plan.json"
        self.target = self.root / "out"
        self.win = self.root / "1.zip"
        self.win.write_bytes(pack({"installer-source.txt": "a"*40, "installer.sha256": "0"*64+"  test.exe",
                                   "test.exe": b"MZfixture"}))

    def reject(self, revision, sha, reason):
        self.plan.write_text(json.dumps({"revision": revision, "archives": {"windows": {"id": 1, "sha256": sha}}}))
        with self.assertRaisesRegex(ValueError, reason):
            prepare(self.plan, self.root, self.target)
        self.assertFalse(self.target.exists())

    def test_bad_digest(self):
        self.reject("a"*40, "0"*64, "SHA-256")

    def test_mixed_versions(self):
        self.reject("b"*40, digest(self.win.read_bytes()), "Mešane")

    def test_invalid_installer(self):
        self.reject("a"*40, digest(self.win.read_bytes()), "Napačna vsebina")

    def test_remote_app_rejected(self):
        config = {"appId": "si.zagorc.kamenzagi.mobile.preview", "server": {"url": "https://example.invalid"}}
        with self.assertRaisesRegex(ValueError, "mobilna"):
            mobile(pack({"assets/capacitor.config.json": json.dumps(config)}), "assets/")


if __name__ == "__main__":
    unittest.main()
