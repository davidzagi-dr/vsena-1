"""Verify the three Actions ZIPs against a trusted branch manifest. Never run binaries."""
import hashlib
import io
import json
import re
import sys
import zipfile
from pathlib import Path


def require(ok, label):
    if not ok:
        raise ValueError(label)


def digest(content):
    return hashlib.sha256(content).hexdigest()


def mobile(content, prefix):
    with zipfile.ZipFile(io.BytesIO(content)) as app:
        require(app.testzip() is None, "Napaka v mobilnem arhivu")
        config = json.loads(app.read(prefix + "capacitor.config.json"))
        require(config["appId"] == "si.zagorc.kamenzagi.mobile.preview" and
                not config.get("server", {}).get("url"), "Napačna mobilna različica")
        page = app.read(prefix + "public/index.html")
        require(b"const connected=false" in page and b"const googleBuild=null" in page,
                "Pričakovan je nepovezan testni profil")
        require(app.getinfo(prefix + "public/mobile-reminders.mjs").file_size > 0, "Manjkajo opomniki")
        if prefix == "assets/":
            require(app.getinfo("classes.dex").file_size and "AndroidManifest.xml" in app.namelist(), "APK")
        else:
            require(app.getinfo(prefix + "App").file_size > 0, "iOS")


def prepare(manifest, source, target):
    plan = json.loads(manifest.read_text(encoding="utf-8"))
    revision = plan["revision"]
    require(re.fullmatch("[a-f0-9]{40}", revision), "Neveljavna revizija")
    tag = revision[:7]
    outputs = {}
    for kind in ("windows", "android", "ios"):
        item = plan["archives"][kind]
        archive = (source / (str(int(item["id"])) + ".zip")).read_bytes()
        require(digest(archive) == item["sha256"], "Napačen SHA-256 za " + kind)
        with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
            name, checks = {
                "windows": ("installer-source.txt", "installer.sha256"),
                "android": ("kamenZAGI-Android-source.txt", "kamenZAGI-Android-test.apk.sha256"),
                "ios": ("source.txt", "SHA256SUMS"),
            }[kind]
            require(bundle.read(name).decode().strip() == revision, "Mešane revizije")
            sums = {}
            for line in bundle.read(checks).decode().splitlines():
                sha, filename = line.split(maxsplit=1)
                require(filename not in sums, "Podvojena datoteka")
                sums[filename] = sha
            if kind == "ios":
                require(set(sums) == {"iphone-arm64.zip", "simulator.zip"}, "Paketa iOS")
            else:
                require(len(sums) == 1, "Pričakovana ena namestitev")
            for filename, sha in sums.items():
                data = bundle.read(filename)
                require(digest(data) == sha, "Napačna vsebina " + filename)
                if kind == "windows":
                    require(filename.endswith(".exe") and data.startswith(b"MZ"), "Namestitev Windows")
                    outputs[f"kamenZAGI-Windows-test-{tag}.exe"] = data
                elif kind == "android":
                    mobile(data, "assets/")
                    outputs[f"kamenZAGI-Android-test-{tag}.apk"] = data
                else:
                    sim = filename == "simulator.zip"
                    mobile(data, "App.app/" if sim else "kamenZAGI-test.xcarchive/Products/Applications/App.app/")
                    outputs[f"kamenZAGI-{filename[:-4]}-{tag}.zip"] = data
    target.mkdir(exist_ok=False)
    for name, data in outputs.items():
        (target / name).write_bytes(data)
        print(digest(data), name)


if __name__ == "__main__":
    prepare(*map(Path, sys.argv[1:]))
