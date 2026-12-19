"""Isolated loopback browser test, with no access to persistent local accounts."""

import os
import secrets
import subprocess
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from services.api.app import configure
from services.api.local import server
from services.api.storage import SQLite

with TemporaryDirectory() as folder:
    token = secrets.token_hex(32)
    member = secrets.token_hex(32)
    third, fourth = secrets.token_hex(32), secrets.token_hex(32)
    release = Path(folder) / "release"
    handle = configure(
        {"STAGE": "local", "WEB_ORIGIN": "http://localhost:3100"},
        store=SQLite(Path(folder) / "db"),
        identities={token: "owner", member: "member", third: "third", fourth: "fourth"},
        secret=secrets.token_bytes(32),
        clock=lambda: datetime(
            2026,
            12,
            31
            if (Path(folder) / "exchange").exists()
            else 25
            if release.exists()
            else 19,
            minute=int((Path(folder) / "minute").exists()),
            tzinfo=UTC,
        ),
    )
    with server(handle, 8000) as api:
        worker = Thread(target=api.serve_forever)
        worker.start()
        try:
            subprocess.run(
                ["node", "apps/web/scripts/api-smoke.mjs"],
                env={
                    **os.environ,
                    "NOOK_SMOKE_TOKEN": token,
                    "NOOK_SMOKE_MEMBER": member,
                    "NOOK_SMOKE_THIRD": third,
                    "NOOK_SMOKE_FOURTH": fourth,
                    "NOOK_EXCHANGE_RELEASE": str(Path(folder) / "exchange"),
                    "NOOK_SMOKE_MINUTE": str(Path(folder) / "minute"),
                    "NOOK_SMOKE_RELEASE": str(release),
                },
                check=True,
            )
        finally:
            api.shutdown()
            worker.join()
