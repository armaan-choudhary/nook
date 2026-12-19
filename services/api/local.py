"""Loopback only. Never log paths, query strings or request bodies."""

import base64
import json
import os
import secrets
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from .app import Handler, body_limit, configure
from .storage import SQLite


def server(
    handle: Handler, port: int = 0, *, cleanup: SQLite | None = None
) -> ThreadingHTTPServer:
    class Loopback(ThreadingHTTPServer):
        next_cleanup = 0.0

        def service_actions(self) -> None:
            if cleanup and time.monotonic() >= self.next_cleanup:
                self.next_cleanup = time.monotonic() + 60
                cleanup.expire_media(int(time.time()))

    class Request(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:
            pass

        def do_GET(self) -> None:
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 <= size <= body_limit(self.command, urlsplit(self.path).path):
                    raise ValueError
                data = self.rfile.read(size)
                raw = data if self.path.startswith("/v1/staging/") else data.decode()
            except ValueError:
                self.send_error(400)
                return
            result = handle(
                {
                    "requestContext": {
                        "http": {
                            "method": self.command,
                            "sourceIp": self.client_address[0],
                            "path": urlsplit(self.path).path,
                        }
                    },
                    "headers": {k.lower(): v for k, v in self.headers.items()},
                    "body": raw,
                    "queryStringParameters": dict(parse_qsl(urlsplit(self.path).query)),
                }
            )
            payload = (
                base64.b64decode(result["body"])
                if result.get("isBase64Encoded")
                else result["body"].encode()
            )
            self.send_response(result["statusCode"])
            for name, value in result["headers"].items():
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(payload)))
            try:
                self.end_headers()
                self.wfile.write(payload)
            except (BrokenPipeError, ConnectionResetError):
                # The tab can abort an outstanding change request on navigation.
                return

        do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = do_GET

    return Loopback(("127.0.0.1", port), Request)


if __name__ == "__main__":
    if os.environ.get("STAGE") != "local":
        raise SystemExit("Set STAGE=local for the loopback server")
    root = Path(".nook-local")
    root.mkdir(mode=0o700, exist_ok=True)
    config = root / "accounts.json"
    if not config.exists():
        with config.open("x") as f:
            json.dump(
                {name: secrets.token_hex(32) for name in ("owner", "friend", "secret")},
                f,
            )
    credentials = json.loads(config.read_text())
    # Keep existing owner, friend, and invitation secret stable across upgrades.
    original_count = len(credentials)
    for name in ("guest3", "guest4", "guest5", "guest6"):
        if name not in credentials:
            credentials[name] = secrets.token_hex(32)
    if len(credentials) > original_count:
        updated = config.with_suffix(".tmp")
        updated.write_text(json.dumps(credentials))
        updated.replace(config)
    secret = bytes.fromhex(credentials.pop("secret"))
    database = SQLite(root / "data.sqlite")
    handle = configure(
        os.environ,
        store=database,
        secret=secret,
        identities={v: k for k, v in credentials.items()},
    )
    with server(handle, 8000, cleanup=database) as api:
        print("Nook API at http://127.0.0.1:8000/v1", flush=True)
        api.serve_forever()
