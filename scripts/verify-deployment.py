"""Check public responses against the exact website package just published."""

import json
import os
import re
import time
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import urlopen


def get(url):
    with urlopen(url, timeout=15) as response:
        if response.status != 200 or response.url != url:
            raise ValueError("unexpected HTTP response")
        return response.headers, response.read()


def verify():
    web = os.environ["NOOK_WEB_ORIGIN"]
    api = os.environ["NOOK_API_ORIGIN"]
    release = os.environ["NOOK_RELEASE"]
    package = Path("dist/hosting/demo") / release
    site = package / "web/demo" / release
    expected = (site / "index.html").read_bytes()
    html = expected.decode()
    policy = re.search(r'connect-src ([^;"]+)', html)
    if not policy or not set(os.environ["NOOK_MEDIA_ORIGINS"].split(",")).issubset(
        policy[1].split()
    ):
        raise SystemExit("Missing media origin in the packaged CSP")
    asset = re.search(r'(?:href|src)="(/_next/static/[^"?]+\.(?:js|css))"', html)
    if not asset:
        raise SystemExit("Missing static asset in the website package")
    static = asset[1]
    manifest = json.loads(next((package / "art").rglob("manifest.json")).read_bytes())
    artwork = manifest["basePath"] + "/" + manifest["assets"][0]["file"]
    if not artwork.startswith("/art/releases/demo/"):
        raise SystemExit("Unexpected artwork prefix")

    # CloudFront edges can briefly return the previous version after an update.
    for attempt in range(12):
        check = "landing page, release content and CSP"
        try:
            if get(web + "/")[1] != expected:
                raise ValueError("release mismatch")
            check = "bootstrap status, cache policy and features"
            headers, body = get(api + "/v1/bootstrap")
            if headers.get("Cache-Control", "").lower() != "private, no-store":
                raise ValueError("cache policy mismatch")
            flags = json.loads(body)["capabilities"]
            if (
                not all(
                    flags[k]
                    for k in (
                        "photoWishes",
                        "doodleWishes",
                        "voiceNoteWishes",
                        "anonymousThreads",
                    )
                )
                or flags["liveSync"]
            ):
                raise ValueError("feature mismatch")
            check = "versioned artwork"
            if get(web + artwork)[1] != (package / artwork.lstrip("/")).read_bytes():
                raise ValueError("art mismatch")
            check = "JS or CSS"
            if (
                get(web + static)[1]
                != (site / urlsplit(static).path.lstrip("/")).read_bytes()
            ):
                raise ValueError("static asset mismatch")
        except (URLError, OSError, ValueError, KeyError):
            if attempt == 11:
                raise SystemExit(f"Live verification failed: {check}") from None
            print(f"Waiting for {check}", flush=True)
            time.sleep(10)
        else:
            print(
                "Passed: HTTPS landing, both CSP origins, bootstrap 200 private no-store, features, artwork and JS/CSS"
            )
            return


if __name__ == "__main__":
    verify()
