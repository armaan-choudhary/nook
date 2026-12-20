"""S3 ObjectCreated media cleaner for hosted wish attachments."""

import hashlib
import os
import re
import time
from collections.abc import Callable
from contextlib import suppress
from datetime import UTC, datetime
from typing import Any
from urllib.parse import unquote_plus

from . import media as media_mod
from .storage import Conflict, Dynamo, Record, Store

STAGE_KEY_RE = re.compile(r"^staging/([0-9a-f]{64})$")


def _delete_quietly(s3: Any, bucket: str, key: str) -> None:
    with suppress(Exception):
        s3.delete_object(Bucket=bucket, Key=key)


def _commit_media_meta(
    db: Store,
    mid: str,
    row: Record,
    clock: Callable[[], datetime],
) -> bool:
    """Commit updated MEDIA#<mid> META while checking active tree binding and expiry."""
    pk = "MEDIA#" + mid
    for attempt in range(4):
        now = clock()
        tree = db.get(("TREE#" + row["binding"][0], "META"))
        if (
            not tree
            or not tree["active"]
            or media_mod.binding(tree) != row["binding"]
            or row["expiresAtEpoch"] <= now.timestamp()
        ):
            return False
        try:
            db.commit(
                {(pk, "META"): (row["revision"], row)},
                check=(("TREE#" + tree["id"], "META"), tree["revision"]),
            )
            return True
        except Conflict:
            if attempt == 3:
                raise
            time.sleep(0.005 * (attempt + 1))
    return False


def process_staged_object(
    db: Store,
    s3: Any,
    stage_bucket: str,
    clean_bucket: str,
    key: str,
    *,
    clock: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> str:
    """Validate, decode, store clean derivative, and update MEDIA#<mid> state.

    Returns one of: 'approved', 'rejected', 'skipped'.
    """
    match = STAGE_KEY_RE.fullmatch(key)
    if not match:
        return "skipped"
    mid = match[1]
    clean_key = f"clean/{mid}"
    try:
        row = db.get(("MEDIA#" + mid, "META"))
        now = clock()
        if (
            not row
            or "wishId" in row
            or row["expiresAtEpoch"] <= now.timestamp()
            or row["state"] != "pending"
        ):
            return "skipped"

        head = s3.head_object(Bucket=stage_bucket, Key=key)
        size = int(head.get("ContentLength", -1))
        content_type = str(head.get("ContentType", "")).split(";", 1)[0].strip().lower()
        if size != row["size"] or content_type != row["mime"]:
            row["state"] = "rejected"
            _commit_media_meta(db, mid, row, clock)
            return "rejected"

        body = s3.get_object(Bucket=stage_bucket, Key=key)["Body"].read()
        if len(body) != row["size"]:
            row["state"] = "rejected"
            _commit_media_meta(db, mid, row, clock)
            return "rejected"

        fingerprint = hashlib.sha256(row["mime"].encode() + b"\0" + body).hexdigest()
        content, attrs = media_mod.clean(body, row["mime"])
        row["fingerprint"] = fingerprint
        uploaded_clean = False
        if content and len(content) <= media_mod.LIMITS[row["kind"]]["maxBytes"]:
            s3.put_object(
                Bucket=clean_bucket,
                Key=clean_key,
                Body=content,
                ContentType=str(attrs["mediaType"]),
                CacheControl="private, no-store",
                ServerSideEncryption="AES256",
            )
            uploaded_clean = True
            row.update(
                state="approved",
                descriptor={"id": mid, "kind": row["kind"], **attrs},
            )
            result = "approved"
        else:
            row["state"] = "rejected"
            result = "rejected"

        committed = _commit_media_meta(db, mid, row, clock)
        if not committed:
            if uploaded_clean:
                _delete_quietly(s3, clean_bucket, clean_key)
            return "skipped"
        return result
    finally:
        _delete_quietly(s3, stage_bucket, key)


def handler(event: Record, context: object) -> Record:
    import boto3  # type: ignore[import-untyped]

    try:
        db = Dynamo(boto3.client("dynamodb"), os.environ["TABLE_NAME"])
        s3 = boto3.client("s3")
        stage_bucket = os.environ["STAGE_BUCKET"]
        clean_bucket = os.environ["CLEAN_BUCKET"]
        processed = 0
        for record in event.get("Records", []):
            s3_info = record.get("s3", {})
            bucket = s3_info.get("bucket", {}).get("name", "")
            raw_key = s3_info.get("object", {}).get("key", "")
            if bucket != stage_bucket or not isinstance(raw_key, str):
                continue
            key = unquote_plus(raw_key)
            process_staged_object(db, s3, stage_bucket, clean_bucket, key)
            processed += 1
        return {"processed": processed}
    except Exception:  # noqa: BLE001 — Lambda log redaction boundary
        raise RuntimeError("Nook media cleaner invocation failed") from None
