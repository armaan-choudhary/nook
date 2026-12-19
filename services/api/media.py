"""Loopback media. Stage in bounded memory and store only immutable derivatives."""

import base64
import hashlib
import io
import json
import re
import subprocess
import sys
import time
import wave
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from threading import BoundedSemaphore

from .storage import Conflict, Record, SQLite, Writes
from .validation import Problem, fields, require

LIMITS: Record = {
    "maxAttachmentsPerWish": 3,
    "image": {
        "maxCount": 1,
        "maxBytes": 3 << 20,
        "allowedMediaTypes": ["image/png", "image/jpeg", "image/webp"],
    },
    "doodle": {
        "maxCount": 1,
        "maxBytes": 1 << 20,
        "allowedMediaTypes": ["image/png", "image/webp"],
    },
    "voiceNote": {
        "maxCount": 1,
        "maxBytes": 2 << 20,
        "allowedMediaTypes": ["audio/webm", "audio/ogg"],
        "maxDurationMs": 60000,
    },
}
WORKERS = BoundedSemaphore(2)


def clean(raw: bytes, mime: str) -> tuple[bytes, Record]:
    if not WORKERS.acquire(False):
        raise Problem(429, "RATE_LIMITED", 3)
    try:
        try:
            job = subprocess.run(
                [
                    sys.executable,
                    "-I",
                    str(Path(__file__).with_name("media_worker.py")),
                    mime,
                ],
                input=raw,
                check=False,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                timeout=7,
            )
        except subprocess.TimeoutExpired:
            return b"", {}
        if job.returncode or not job.stdout:
            return b"", {}
        attrs: Record = {"mediaType": "image/webp", "sizeBytes": len(job.stdout)}
        if mime.startswith("audio/"):
            with wave.open(io.BytesIO(job.stdout), "rb") as audio:
                attrs.update(
                    mediaType="audio/wav", durationMs=(audio.getnframes() + 15) // 16
                )
        return job.stdout, attrs
    finally:
        WORKERS.release()


def binding(tree: Record) -> list[object]:
    return [tree["id"], tree["epoch"]]


class Media:
    def __init__(self, db: SQLite, digest: Callable[..., str]):
        self.db = db
        self.digest = digest

    def grant(self, tree: Record, body: Record, key: str, now: datetime) -> Record:
        fields(body, "treeToken kind mediaType sizeBytes", "durationMs")
        kind = body["kind"]
        require(kind in ("image", "voiceNote", "doodle"))
        limit = LIMITS[kind]
        require(
            body["mediaType"] in limit["allowedMediaTypes"]
            and type(body["sizeBytes"]) is int
            and 0 < body["sizeBytes"] <= limit["maxBytes"]
        )
        if kind == "voiceNote":
            require(
                type(body.get("durationMs")) is int and 0 < body["durationMs"] <= 60000
            )
        else:
            require("durationMs" not in body)
        self.db.expire_media(int(now.timestamp()))
        mid = self.digest("upload", tree["id"], str(tree["epoch"]), key)
        meta = ("MEDIA#" + mid, "META")
        prior = self.db.get(meta)
        signature = self.digest(mid, json.dumps(body, sort_keys=True))
        if prior:
            if prior["signature"] != signature:
                raise Problem(409, "KEY_REUSED")
            if "wishId" in prior:
                raise Problem(422, "INVALID_INPUT")
            expiry = prior["expiresAtEpoch"]
        else:
            minute = int(now.timestamp()) // 60
            quota = ("LIMIT#" + self.digest("media", tree["id"], str(minute)), "COUNT")
            count = self.db.get(quota) or {"count": 0, "revision": 0}
            if count["count"] >= 24:
                raise Problem(429, "RATE_LIMITED", 60 - int(now.timestamp()) % 60)
            expiry = min(
                int(now.timestamp()) + 600,
                int(datetime.fromisoformat(tree["cutoff"]).timestamp()),
            )
            row = {
                "binding": binding(tree),
                "signature": signature,
                "expiresAtEpoch": expiry,
                "kind": kind,
                "mime": body["mediaType"],
                "size": body["sizeBytes"],
                "state": "pending",
            }
            self.db.commit(
                {
                    meta: (0, row),
                    quota: (
                        count["revision"],
                        {
                            "count": count["count"] + 1,
                            "expiresAtEpoch": (minute + 2) * 60,
                        },
                    ),
                },
                check=(("TREE#" + tree["id"], "META"), tree["revision"]),
            )
        return {
            "mediaId": mid,
            "uploadUrl": "/v1/staging/" + mid,
            "maxBytes": body["sizeBytes"],
            "expiresAt": datetime.fromtimestamp(expiry, now.tzinfo).isoformat(),
            "requiredHeaders": {
                "Content-Type": body["mediaType"],
                "Idempotency-Key": self.digest("put", mid, str(expiry)),
            },
        }

    def get(self, mid: str, now: datetime) -> Record:
        require(isinstance(mid, str) and re.fullmatch("[0-9a-f]{64}", mid))
        row = self.db.get(("MEDIA#" + mid, "META"))
        if not row or "wishId" in row or row["expiresAtEpoch"] <= now.timestamp():
            raise Problem(422, "INVALID_INPUT")
        return row

    def put(
        self, mid: str, raw: bytes, mime: str, key: str, clock: Callable[[], datetime]
    ) -> None:
        row = self.get(mid, clock())
        require(key == self.digest("put", mid, str(row["expiresAtEpoch"])))
        fingerprint = self.digest("upload", mid, mime, hashlib.sha256(raw).hexdigest())
        if row["state"] != "pending":
            if row.get("fingerprint") == fingerprint:
                return
            raise Problem(409, "KEY_REUSED")
        require(mime == row["mime"] and len(raw) == row["size"])
        content, attrs = clean(raw, mime)
        pk = "MEDIA#" + mid
        row["fingerprint"] = fingerprint
        row["state"] = "rejected"
        writes: Writes = {}
        if content and len(content) <= LIMITS[row["kind"]]["maxBytes"]:
            row.update(
                state="approved", descriptor={"id": mid, "kind": row["kind"], **attrs}
            )
            writes[pk, "CLEAN"] = (0, {"bytes": base64.b64encode(content).decode()})
        writes[pk, "META"] = (row["revision"], row)
        for attempt in range(4):
            now = clock()
            tree = self.db.get(("TREE#" + row["binding"][0], "META"))
            if (
                not tree
                or not tree["active"]
                or binding(tree) != row["binding"]
                or row["expiresAtEpoch"] <= now.timestamp()
            ):
                raise Problem()
            try:
                self.db.commit(
                    writes, check=(("TREE#" + tree["id"], "META"), tree["revision"])
                )
                return
            except Conflict:
                if attempt == 3:
                    raise
                time.sleep(0.005 * (attempt + 1))

    def status(self, tree: Record, body: Record, now: datetime) -> Record:
        fields(body, "treeToken mediaId")
        row = self.get(body["mediaId"], now)
        require(row["binding"] == binding(tree))
        return {"mediaId": body["mediaId"], "state": row["state"]}

    def claim(
        self, tree: Record, ids: list[str], wid: str, now: datetime, writes: Writes
    ) -> list[Record]:
        require(
            isinstance(ids, list) and 1 <= len(ids) <= LIMITS["maxAttachmentsPerWish"]
        )
        result = []
        kinds: set[str] = set()
        for mid in ids:
            row = self.get(mid, now)
            require(
                row["state"] == "approved"
                and row["binding"] == binding(tree)
                and row["kind"] not in kinds
            )
            kinds.add(row["kind"])
            del row["expiresAtEpoch"]
            row.pop("fingerprint", None)
            row["wishId"] = wid
            writes["MEDIA#" + mid, "META"] = (row["revision"], row)
            result.append(row["descriptor"])
        return result
