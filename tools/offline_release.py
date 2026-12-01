"""Pack a self-hosted release on a build host, then verify and load it without a registry."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OPS = ROOT / "ops/offline"
BASES = {
    "zincc-offline-ingress:p12": "nginx@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3",
    "zincc-offline-postgres:p12": "postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1",
    "zincc-offline-keycloak:p12": "quay.io/keycloak/keycloak@sha256:7e66a96e4739239070aeaf72e4c5decf0f7f682cfc725b9f7ea2b336eaba38b3",
}
INSTALL_FILES = ("compose.yaml", "realm.json", "bootstrap.sql", "nginx.conf", "model.yaml", "local-model.properties")
ADMIN_FILES = ("provision-personal.sql", "team-member.sql", "team-policy.sql", "audit-export.sql", "audit-expire.sql")
FILES = (*INSTALL_FILES, *ADMIN_FILES, "images.tar")
SECRETS = ("POSTGRES_PASSWORD", "SERVICE_PASSWORD", "MIGRATOR_PASSWORD", "IDENTITY_PASSWORD",
           "ADMIN_PASSWORD", "CLIENT_SECRET")


def docker(*args):
    return subprocess.check_output(["docker", *map(str, args)], text=True).strip()


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def pack(folder, jar):
    folder.mkdir(parents=True, exist_ok=False)
    app = "zincc-control-plane:" + digest(jar)[:24]
    with tempfile.TemporaryDirectory(dir=folder) as context:
        shutil.copyfile(jar, Path(context) / "app.jar")
        shutil.copyfile(OPS / "Dockerfile", Path(context) / "Dockerfile")
        docker("build", "--network=none", "--pull=false", "-t", app, context)
    for alias, ref in BASES.items():
        docker("tag", ref, alias)
    for name in INSTALL_FILES:
        shutil.copyfile(OPS / name, folder / name)
    for name in ADMIN_FILES:
        shutil.copyfile(OPS.parent / name, folder / name)
    images = {tag: docker("image", "inspect", tag, "--format", "{{.Id}}") for tag in (app, *BASES)}
    docker("save", "-o", folder / "images.tar", *images)
    manifest = {"format": 1, "app": app, "images": images,
                "files": {name: digest(folder / name) for name in FILES}}
    (folder / "release.json").write_text(json.dumps(manifest, indent=2)+"\n", encoding="utf-8")
    return digest(folder / "release.json")


def load(folder, trusted_digest, installation):
    if installation.resolve() == folder.resolve() or folder.resolve() in installation.resolve().parents:
        raise ValueError("Keep installation secrets outside the transferable bundle")
    if installation.exists() and any(p.name != ".env" for p in installation.iterdir()):
        raise ValueError("Choose a fresh install directory, optionally containing the existing .env")
    manifest_file = folder / "release.json"
    if digest(manifest_file) != trusted_digest:
        raise ValueError("Manifest differs from the trusted build digest")
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    if manifest["format"] != 1 or set(manifest["files"]) != set(FILES):
        raise ValueError("Unknown release format")
    for name in FILES:
        if digest(folder / name) != manifest["files"][name]:
            raise ValueError(f"Corrupt release file: {name}")
    docker("load", "-i", folder / "images.tar")
    for tag, expected in manifest["images"].items():
        if docker("image", "inspect", tag, "--format", "{{.Id}}") != expected:
            raise ValueError(f"Unexpected image: {tag}")
    # An upgrade must preserve the deployment's existing credentials.
    installation.mkdir(parents=True, exist_ok=True)
    for name in (*INSTALL_FILES, *ADMIN_FILES):
        shutil.copyfile(folder / name, installation / name)
    secrets_file = installation / ".env"
    if not secrets_file.exists():
        flags = os.O_EXCL | os.O_WRONLY | os.O_CREAT
        with os.fdopen(os.open(secrets_file, flags, 0o600), "w") as env:
            for key in SECRETS:
                env.write(f"ZINCC_{key}={secrets.token_hex(32)}\n")
    (installation / "image.env").write_text("ZINCC_APP_IMAGE="+manifest["app"]+"\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    cmd = parser.add_subparsers(dest="action", required=True)
    build = cmd.add_parser("pack")
    build.add_argument("folder", type=Path)
    build.add_argument("--jar", type=Path, required=True)
    install = cmd.add_parser("load")
    install.add_argument("folder", type=Path)
    install.add_argument("--manifest-sha256", required=True)
    install.add_argument("--install-dir", required=True, type=Path)
    args = parser.parse_args()
    if args.action == "pack":
        print(pack(args.folder, args.jar))
    else:
        load(args.folder, args.manifest_sha256, args.install_dir)
