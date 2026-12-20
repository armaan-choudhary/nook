"""Build stage-specific static files offline with respect to AWS. Never publish."""

import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

WEB = Path("apps/web")
POLICY = Path("services/api/policy.json")


def settings(env):
    stage = env.get("NOOK_STAGE", "")
    release = env.get("NOOK_RELEASE", "")
    if stage not in {"dev", "demo", "prod"} or not re.fullmatch(
        r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}", release
    ):
        raise ValueError("Invalid NOOK_STAGE or NOOK_RELEASE")
    config = {
        "NOOK_WEB_ORIGIN": env.get("NOOK_WEB_ORIGIN", ""),
        "NEXT_PUBLIC_API_ORIGIN": env.get("NOOK_API_ORIGIN", ""),
        "NEXT_PUBLIC_AUTH_ISSUER": env.get("NOOK_OAUTH_ORIGIN", ""),
    }
    for key, value in config.items():
        if not re.fullmatch(r"https://[a-z0-9-]+(?:\.[a-z0-9-]+)+", value):
            raise ValueError(f"Invalid HTTPS origin for {key}")
    client = env.get("NOOK_CLIENT_ID", "")
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", client):
        raise ValueError("Invalid NOOK_CLIENT_ID")
    live = env.get("NOOK_APPSYNC_URL", "")
    if live and not re.fullmatch(
        r"https://[a-z0-9-]+\.appsync-api\.[a-z0-9-]+\.amazonaws\.com/graphql", live
    ):
        raise ValueError("Invalid AppSync endpoint")
    media_raw = env.get("NOOK_MEDIA_ORIGINS", "")
    media_origins: list[str] = []
    if media_raw:
        for origin in [item.strip() for item in media_raw.split(",")]:
            if not re.fullmatch(r"https://[a-z0-9-]+(?:\.[a-z0-9-]+)+", origin):
                raise ValueError(
                    f"Invalid HTTPS origin in NOOK_MEDIA_ORIGINS: {origin}"
                )
            media_origins.append(origin)
    config.update(
        NEXT_PUBLIC_APPSYNC_URL=live,
        NOOK_MEDIA_ORIGINS=",".join(media_origins),
        NEXT_PUBLIC_AUTH_CLIENT_ID=client,
        NEXT_PUBLIC_FIXTURE_MODE="",
        NOOK_STATIC_EXPORT="1",
    )
    return stage, release, config


def secure_html(html, config):
    # Next embeds inline hydration scripts. Allow only the exact emitted bytes.
    hashes = {
        "'sha256-"
        + base64.b64encode(hashlib.sha256(body.encode()).digest()).decode()
        + "'"
        for body in re.findall(r"<script[^>]*>(.*?)</script>", html, re.DOTALL)
        if body
    }
    if not hashes or "<head>" not in html:
        raise ValueError("Unexpected Next HTML")
    socket = (
        config.get("NEXT_PUBLIC_APPSYNC_URL", "")
        .replace("https://", "wss://")
        .replace(".appsync-api.", ".appsync-realtime-api.")
        .removesuffix("/graphql")
    )
    socket = " " + socket if socket else ""
    media = (
        " " + " ".join(config["NOOK_MEDIA_ORIGINS"].split(","))
        if config.get("NOOK_MEDIA_ORIGINS")
        else ""
    )
    csp = (
        "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; "
        "img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
        f"connect-src 'self' {config['NEXT_PUBLIC_API_ORIGIN']} {config['NEXT_PUBLIC_AUTH_ISSUER']}{socket}{media}; "
        "script-src 'self' " + " ".join(sorted(hashes))
    )
    return html.replace(
        "<head>",
        f'<head><meta http-equiv="Content-Security-Policy" content="{csp}">',
        1,
    )


def package(export, target, stage, release, config):
    policy = json.loads(POLICY.read_text())
    manifest = json.loads((export / "art/manifest.json").read_text())
    revision = manifest["revision"]
    if revision != policy["artRevision"] or not re.fullmatch(
        r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}", revision
    ):
        raise ValueError("Invalid or mismatched artwork revision")
    if manifest["basePath"] != "/art/nook/runtime":
        raise ValueError("Unexpected public artwork directory")
    art = Path("art/releases") / stage / revision
    for asset in manifest["assets"]:
        file = asset["file"]
        if not re.fullmatch(r"[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+\.png", file):
            raise ValueError("Unexpected scene file")
        data = (export / "art/nook/runtime" / file).read_bytes()
        if hashlib.sha256(data).hexdigest() != asset["sha256"]:
            raise ValueError("Scene digest mismatch")
        dest = target / art / file
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    manifest["basePath"] = "/" + art.as_posix()
    (target / art / "manifest.json").write_text(json.dumps(manifest))
    web = target / "web" / stage / release
    shutil.copytree(export, web)
    for path in web.glob("**/*.html"):
        path.write_text(secure_html(path.read_text(), config))
    for path in (web / "_next/static").rglob("*.js"):
        if re.search(
            rb"tok_tree_aarav|u_aarav|setFixtureClockOffsetMs", path.read_bytes()
        ):
            raise ValueError("Fixture code in hosted release")
    for route in ("index", "auth", "visit", "exchange/join", "exchanges/shell"):
        for suffix in (".html", ".txt"):
            if not (web / (route + suffix)).is_file():
                raise ValueError(f"Missing static route {route}{suffix}")


if __name__ == "__main__":
    stage, release, config = settings(os.environ)
    output = Path("dist/hosting") / stage / release
    if output.exists():
        raise SystemExit(
            "Choose a fresh NOOK_RELEASE. Existing packages are immutable."
        )
    subprocess.run(
        ["npm", "--prefix", str(WEB), "run", "build"],
        env=os.environ | config,
        check=True,
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as temp:
        package(WEB / "out", Path(temp), stage, release, config)
        Path(temp).rename(output)
    print("Local hosting package:", output)
