"""Only an authorized post-reveal read fetches the private wish row."""

import json
import re
import unicodedata
from collections.abc import Callable
from datetime import UTC, datetime
from ipaddress import ip_network
from uuid import uuid4

from .media import Media
from .storage import Conflict, Record, Store, Writes
from .validation import Problem, fields, label, require


def stamp(now: datetime) -> str:
    return now.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def decoration(row: Record) -> Record:
    return {k: row[k] for k in ("id", "styleId", "placementKey")}


def command_key(key: str) -> None:
    require(isinstance(key, str) and re.fullmatch(r"[!-~]{1,128}", key))


class Wishes:
    def __init__(self, db: Store, policy: Record, digest: Callable[..., str]):
        self.media: Media | None = None
        self.db = db
        self.limits = policy["limits"]
        self.styles = policy["supportedOrnamentIds"]
        self.digest = digest

    def accepting(self, tree: Record, now: datetime) -> bool:
        return (
            now < datetime.fromisoformat(tree["cutoff"])
            and tree["count"] < self.limits["maxOrnamentsPerTree"]
        )

    def listing(self, tree: Record, now: datetime, *, owner: bool) -> list[Record]:
        pk = "TREE#" + tree["id"]
        rows = self.db.query(pk, "ORN#")
        # A rotation, submission or removal during the query requires a fresh projection.
        current = self.db.get((pk, "META"))
        if not current or current["revision"] != tree["revision"]:
            raise Conflict
        rows.sort(key=lambda row: row["slot"])
        if not owner:
            return [decoration(row) for row in rows]
        sealed = now < datetime.fromisoformat(tree["reveal"])
        return [
            {
                **decoration(row),
                "createdAt": row["createdAt"],
                **(
                    {"attachmentKinds": [a["kind"] for a in row["attachments"]]}
                    if "attachments" in row
                    else {}
                ),
                "wishId": row["wishId"],
                "senderLabel": row.get("senderLabel"),
                "isAnonymous": "senderLabel" not in row,
                "revealAt": tree["reveal"],
                "state": "sealed"
                if sealed
                else "opened"
                if row.get("openedAt")
                else "revealable",
            }
            for row in rows
        ]

    def quotas(self, writes: Writes, tree: Record, source: str, now: datetime) -> None:
        # Count accepted submissions only. HMAC inputs rotate with each minute.
        if source != "unknown":
            source = str(
                ip_network(source + ("/64" if ":" in source else "/24"), strict=False)
            )
        minute = int(now.timestamp()) // 60
        for scope, value, limit in (
            ("source", source, 8),
            ("invite", tree["id"] + ":" + str(tree["epoch"]), 16),
            ("tree", tree["id"], 24),
        ):
            key = ("LIMIT#" + self.digest(scope, value, str(minute)), "COUNT")
            prior = self.db.get(key)
            count = prior["count"] if prior else 0
            if count >= limit:
                raise Problem(
                    429, "RATE_LIMITED", (minute + 1) * 60 - int(now.timestamp())
                )
            writes[key] = (
                prior["revision"] if prior else 0,
                {"count": count + 1, "expiresAtEpoch": (minute + 2) * 60},
            )

    def submit(
        self,
        tree: Record,
        body: Record,
        key: str,
        source: str,
        now: datetime,
        clock: Callable[[], datetime],
    ) -> Record:
        command_key(key)
        fields(
            body,
            "treeToken styleId text senderMode",
            "senderLabel attachments" if self.media else "senderLabel",
        )
        pk = "TREE#" + tree["id"]
        scope = self.digest("wish", tree["id"], str(tree["epoch"]), key)
        receipt_key = ("REQUEST#" + scope, "SUBMIT")
        # Equal messages under different keys must not share a stored digest.
        payload = json.dumps(body, sort_keys=True)
        fingerprint = "v2:" + self.digest("wish-body", scope, payload)
        prior = self.db.get(receipt_key)
        if prior and prior["expiresAtEpoch"] > now.timestamp():
            # Honor pre-upgrade receipts during their 24-hour retry window.
            expected = (
                fingerprint
                if prior["fingerprint"].startswith("v2:")
                else self.digest("wish-body", payload)
            )
            if prior["fingerprint"] != expected:
                raise Problem(409, "KEY_REUSED")
            receipt: Record = prior["receipt"]
            if not self.db.get((pk, "ORN#" + receipt["ornament"]["id"])):
                raise Problem()
            return receipt
        require(body["styleId"] in self.styles)
        text = body["text"]
        require(
            isinstance(text, str)
            and text.strip()
            and len(text) <= self.limits["maxWishLength"]
        )
        require(
            all(
                c in "\r\n\t" or unicodedata.category(c) not in ("Cc", "Cs")
                for c in text
            )
        )
        require(body["senderMode"] in ("named", "anonymous"))
        if not self.accepting(tree, now):
            raise Problem(422, "LIMIT_REACHED")
        oid, wid = uuid4().hex, uuid4().hex
        slot = tree["nextSlot"]
        ornament: Record = {
            "id": oid,
            "wishId": wid,
            "styleId": body["styleId"],
            "placementKey": f"slot_{slot:02d}",
            "slot": slot,
            "createdAt": stamp(now),
        }
        if body["senderMode"] == "named":
            ornament["senderLabel"] = label(
                body.get("senderLabel"), self.limits["maxGuestNameLength"]
            )
        else:
            require("senderLabel" not in body)
        receipt = {"ornament": decoration(ornament), "createdAt": ornament["createdAt"]}
        tree["count"] += 1
        tree["nextSlot"] += 1
        # META's revision also guards the verified invitation epoch, cap and next slot.
        writes: Writes = {
            (pk, "META"): (tree["revision"], tree),
            (pk, "ORN#" + oid): (0, ornament),
            (pk, "WISH#" + wid): (0, {"ornamentId": oid, "text": text.strip()}),
            receipt_key: (
                prior["revision"] if prior else 0,
                {
                    "receipt": receipt,
                    "fingerprint": fingerprint,
                    "expiresAtEpoch": int(now.timestamp()) + 86400,
                },
            ),
        }
        if "attachments" in body and self.media:
            ornament["attachments"] = self.media.claim(
                tree, body["attachments"], wid, now, writes
            )
        self.quotas(writes, tree, source, now)
        # The storage lookups can straddle a cutoff or a quota window.
        commit_time = clock()
        if commit_time >= datetime.fromisoformat(tree["cutoff"]):
            raise Problem()
        if int(commit_time.timestamp()) // 60 != int(now.timestamp()) // 60:
            raise Conflict
        for attachment in ornament.get("attachments", []):
            if self.media:
                self.media.get(attachment["id"], commit_time)
        self.db.commit(writes)
        return receipt

    def read(self, tree: Record, wid: str, now: datetime, key: str | None) -> Record:
        if now < datetime.fromisoformat(tree["reveal"]):
            raise Problem(423, "SEALED")
        pk = "TREE#" + tree["id"]
        wish = self.db.get((pk, "WISH#" + wid))
        if not wish:
            raise Problem()
        ornament_key = (pk, "ORN#" + wish["ornamentId"])
        row = self.db.get(ornament_key)
        if not row or row["wishId"] != wid:
            raise Problem()
        if key is not None:
            command_key(key)
            # The first timestamp doubles as the receipt for this bodyless command.
            if "openedAt" not in row:
                row["openedAt"] = stamp(now)
                self.db.commit({ornament_key: (row["revision"], row)})
            return {"openedAt": row["openedAt"]}
        return {
            "wishId": wid,
            "ornamentId": row["id"],
            "text": wish["text"],
            **({"attachments": row["attachments"]} if "attachments" in row else {}),
            "revealAt": tree["reveal"],
            "senderLabel": row.get("senderLabel"),
            "isAnonymous": "senderLabel" not in row,
            "openedAt": row.get("openedAt"),
        }

    def remove(self, tree: Record, oid: str, match: str) -> Record:
        require(re.fullmatch(r"[0-9]+", match))
        if match != str(tree["revision"]):
            raise Problem(409, "VERSION_CONFLICT")
        pk = "TREE#" + tree["id"]
        row = self.db.get((pk, "ORN#" + oid))
        if not row:
            raise Problem()
        tree["count"] -= 1
        # WISH rows are immutable once created. Delete at revision 1 without loading the text.
        writes: Writes = {
            (pk, "META"): (tree["revision"], tree),
            (pk, "ORN#" + oid): (row["revision"], None),
            (pk, "WISH#" + row["wishId"]): (1, None),
        }
        attachments = row.get("attachments", [])
        clean_s3_ids: list[str] = []
        for attachment in attachments:
            media_pk = "MEDIA#" + attachment["id"]
            meta = self.db.get((media_pk, "META"))
            if not meta or meta.get("wishId") != row["wishId"]:
                raise Problem()
            writes[media_pk, "META"] = (meta["revision"], None)
            if self.media is None or self.media.s3 is None:
                # Local CLEAN rows are immutable once written by the cleaner; delete at revision 1.
                writes[media_pk, "CLEAN"] = (1, None)
            else:
                clean_s3_ids.append(attachment["id"])
        self.db.commit(writes)
        if self.media is not None and self.media.s3 is not None:
            for mid in clean_s3_ids:
                self.media.delete_clean(mid)
        return {}
