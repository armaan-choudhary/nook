"""Profile, seasonal tree and invitation use cases."""

import hashlib
import hmac
import json
import re
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4
from zoneinfo import available_timezones

from .exchanges import Exchanges
from .storage import Conflict, Record, Store, Writes
from .threads import conversation, mailbox
from .validation import Problem, fields, label, require, version
from .wishes import Wishes, command_key, stamp

CATALOGUE = json.loads(Path(__file__).with_name("catalogue.json").read_text())
ZONES = available_timezones()


def appearance(value: Any) -> Record:
    require(isinstance(value, dict))
    fields(value, "version tree topper pet petName lights decor")
    require(type(value["version"]) is int and value["version"] == 1)
    for field, group, defaults in [
        ("tree", "trees", ["spruce"]),
        ("topper", "toppers", ["star", "none"]),
        ("pet", "pets", ["tabby", "none"]),
        ("lights", "lights", ["original", "off"]),
    ]:
        require(value[field] in defaults + CATALOGUE[group])
    decor = value["decor"]
    require(isinstance(decor, dict) and set(decor) <= set(CATALOGUE["anchors"]))
    require(all(v in CATALOGUE["decor"] for v in decor.values()))
    require(len(set(decor.values())) == len(decor))
    name = label(value["petName"], 20, True)
    require("://" not in name)
    return {**value, "petName": "" if value["pet"] == "none" else name}


class Trees:
    def __init__(self, store: Store, secret: bytes, policy: Record, origin: str):
        self.db = store
        self.secret = secret
        self.policy = policy
        self.season = policy["season"]
        self.origin = origin
        self.exchanges = Exchanges(store, policy, origin, self.digest)
        self.wishes = Wishes(store, policy, self.digest)

    def digest(self, *parts: str) -> str:
        return hmac.digest(self.secret, json.dumps(parts).encode(), "sha256").hex()

    def profile(self, uid: str, patch: Record | None = None) -> Record:
        key = ("USER#" + uid, "PROFILE")
        row = self.db.get(key)
        if not row:
            self.db.commit(
                {
                    key: (
                        0,
                        {
                            "displayName": "Friend",
                            "locale": self.policy["supportedLocales"][0],
                            "timeZone": self.season["timeZone"],
                        },
                    )
                }
            )
            row = self.db.get(key)
            if not row:
                raise Conflict
        if patch is not None:
            fields(patch, "expectedVersion", "displayName locale timeZone")
            version(patch, row)
            require(len(patch) > 1)
            if "displayName" in patch:
                row["displayName"] = label(patch["displayName"], 40)
            if "locale" in patch:
                require(patch["locale"] in self.policy["supportedLocales"])
                row["locale"] = patch["locale"]
            if "timeZone" in patch:
                require(
                    isinstance(patch["timeZone"], str) and patch["timeZone"] in ZONES
                )
                row["timeZone"] = patch["timeZone"]
            self.db.commit({key: (row["revision"], row)})
            row["revision"] += 1
        return {
            "userId": uid,
            "activeSeasonId": self.season["id"],
            "version": row["revision"],
            **{k: row[k] for k in ("displayName", "locale", "timeZone")},
        }

    def public(self, tree: Record) -> Record:
        result = {
            "displayName": self.profile(tree["owner"])["displayName"],
            "styleId": tree["styleId"],
        }
        if "appearance" in tree:
            result["appearance"] = tree["appearance"]
        return result

    def summary(self, tree: Record, now: datetime) -> Record:
        active = tree["active"] and now < datetime.fromisoformat(tree["expiresAt"])
        return {
            **self.public(tree),
            "id": tree["id"],
            "seasonId": tree["seasonId"],
            "version": tree["revision"],
            "shareActive": active,
            "shareExpiresAt": tree["expiresAt"] if active else None,
            "ornamentCount": tree["count"],
        }

    def owned(self, uid: str, tid: str) -> Record:
        tree = self.db.get(("TREE#" + tid, "META"))
        if not tree or tree["owner"] != uid:
            raise Problem()
        return tree

    def invited(self, token: object, now: datetime) -> Record:
        if not isinstance(token, str) or not re.fullmatch("[0-9a-f]{64}", token):
            raise Problem()
        link = self.db.get(("LINK#" + self.digest("link", token), "META"))
        if (
            not link
            or link["purpose"] != "tree"
            or now.timestamp() >= link["expiresAtEpoch"]
        ):
            raise Problem()
        tree = self.db.get(("TREE#" + link["treeId"], "META"))
        if not tree or not tree["active"] or tree["epoch"] != link["epoch"]:
            raise Problem()
        return tree

    def visit(self, body: Record, now: datetime) -> Record:
        fields(body, "token", "cursor")
        tree = self.invited(body["token"], now)
        return {
            **self.public(tree),
            "treeId": tree["id"],
            "canContribute": self.wishes.accepting(tree, now),
            "acceptingUntil": tree["cutoff"],
            "revealAt": tree["reveal"],
            "ornaments": self.wishes.listing(tree, now, owner=False),
            "nextCursor": None,
        }

    def command(
        self,
        uid: str,
        tid: str | None,
        revoke: bool,
        body: Record,
        key: str,
        now: datetime,
    ) -> Record:
        require(isinstance(key, str) and re.fullmatch(r"[!-~]{1,128}", key))
        action = "create" if tid is None else "revoke" if revoke else "issue"
        scope = self.digest("receipt", uid, action, tid or self.season["id"], key)
        receipt_key = ("REQUEST#" + uid, "OP#" + scope)
        # Read the owner/version first. A concurrent issue between these reads
        # can publish a newer receipt, in which case retry from a fresh tree.
        owned_tree = self.owned(uid, tid) if tid is not None else None
        old = self.db.get(receipt_key)
        replay = old if old and old["expiresAtEpoch"] > now.timestamp() else None
        fingerprint = self.digest("payload", json.dumps(body, sort_keys=True))
        if replay and replay["fingerprint"] != fingerprint:
            raise Problem(409, "KEY_REUSED")
        receipt: Record = {
            "fingerprint": fingerprint,
            "expiresAtEpoch": int(now.timestamp()) + 86400,
        }
        writes: Writes = {receipt_key: (old["revision"] if old else 0, receipt)}
        if tid is None:
            fields(body, "seasonId styleId")
            require(
                body["seasonId"] == self.season["id"]
                and body["styleId"] in self.policy["supportedTreeStyles"]
            )
            pointer = ("USER#" + uid, "SEASON#" + self.season["id"])
            existing = self.db.get(pointer)
            if existing:
                tree = self.owned(uid, existing["id"])
            else:
                if now >= datetime.fromisoformat(self.season["acceptingWishesUntil"]):
                    raise Problem()
                self.profile(uid)
                new_id = uuid4().hex
                tree = {
                    **body,
                    "id": new_id,
                    "owner": uid,
                    "revision": 1,
                    "active": False,
                    "epoch": 0,
                    "count": 0,
                    "nextSlot": 1,
                    "cutoff": self.season["acceptingWishesUntil"],
                    "reveal": self.season["wishRevealAt"],
                    "expiresAt": None,
                }
                writes[pointer] = (0, {"id": new_id})
                writes[("TREE#" + new_id, "META")] = (0, tree)
            if not replay:
                receipt["treeId"] = tree["id"]
                self.db.commit(writes)
            return self.summary(tree, now)

        assert owned_tree is not None
        tree = owned_tree
        fields(body, "expectedVersion")
        if replay:
            if replay["epoch"] > tree["epoch"]:
                raise Conflict
            if replay["epoch"] != tree["epoch"]:
                raise Problem(409, "VERSION_CONFLICT")
            receipt = replay
        else:
            version(body, tree)
            tree["epoch"] += 1
            tree["active"] = not revoke
            tree["expiresAt"] = None if revoke else tree["cutoff"]
            receipt.update(epoch=tree["epoch"], version=tree["revision"] + 1)
            writes[("TREE#" + tid, "META")] = (tree["revision"], tree)
        if revoke:
            result: Record = {"shareActive": False, "version": receipt["version"]}
        else:
            expiry = datetime.fromisoformat(tree["expiresAt"])
            if now >= expiry:
                raise Problem()
            token = self.digest("tree-invite", tid, str(tree["epoch"]), scope)
            writes[("LINK#" + self.digest("link", token), "META")] = (
                0,
                {
                    "purpose": "tree",
                    "treeId": tid,
                    "epoch": tree["epoch"],
                    "expiresAtEpoch": int(expiry.timestamp()),
                },
            )
            result = {
                "shareUrl": self.origin + "/visit#token=" + token,
                "expiresAt": tree["expiresAt"],
                "version": receipt["version"],
            }
        if not replay:
            self.db.commit(writes)
        return result

    def dispatch(
        self,
        method: str,
        path: str,
        subject: str | None,
        body: Record,
        query: Record,
        key: str,
        clock: Callable[[], datetime],
        source: str,
        if_match: str,
    ) -> Record:
        for attempt in range(6):
            try:
                now = clock()
                media = self.wishes.media
                if (
                    media
                    and method == "POST"
                    and path
                    in (
                        "/v1/visits/uploads",
                        "/v1/visits/uploads/complete",
                        "/v1/visits/uploads/status",
                    )
                ):
                    tree = self.invited(body.get("treeToken"), now)
                    if not path.endswith("/status"):
                        command_key(key)
                    if path.endswith("/uploads"):
                        if not self.wishes.accepting(tree, now):
                            raise Problem(422, "LIMIT_REACHED")
                        return media.grant(tree, body, key, now)
                    return media.status(tree, body, now)
                if (method, path) == ("POST", "/v1/visits/wishes"):
                    return self.wishes.submit(
                        self.invited(body.get("treeToken"), now),
                        body,
                        key,
                        source,
                        now,
                        clock,
                    )
                if (method, path) == ("POST", "/v1/visits"):
                    return self.visit(body, now)
                if (method, path) == ("POST", "/v1/exchange-previews"):
                    return self.exchanges.preview(body, now)
                if not subject:
                    raise Problem(401, "SIGN_IN_REQUIRED")
                uid = hashlib.sha256(subject.encode()).hexdigest()
                if path == "/v1/me/mailbox" and method == "GET":
                    return mailbox(self.db, uid, now)
                thread = re.fullmatch(
                    r"/v1/exchanges/([a-f0-9]{32})/threads/(giving|receiving)", path
                )
                if thread and method in ("GET", "POST"):
                    return conversation(
                        self.db,
                        self.exchanges.state(thread[1], uid),
                        uid,
                        thread[2],
                        now,
                        body if method == "POST" else None,
                        key,
                    )
                if path == "/v1/exchanges" and method == "POST":
                    return self.exchanges.create(
                        uid, self.profile(uid)["displayName"], body, key, now
                    )
                if path.startswith("/v1/exchanges/"):
                    return self.exchanges.dispatch(method, path, uid, body, key, clock)
                if path == "/v1/me" and method in ("GET", "PATCH"):
                    return self.profile(uid, body if method == "PATCH" else None)
                if method == "GET" and path in ("/v1/me/tree", "/v1/me/exchanges"):
                    fields(query, "seasonId", "cursor")
                    require(query["seasonId"] == self.season["id"])
                    if path.endswith("exchanges"):
                        return self.exchanges.listing(uid, query, now)
                    ptr = self.db.get(("USER#" + uid, "SEASON#" + self.season["id"]))
                    owned = self.owned(uid, ptr["id"]) if ptr else None
                    return {
                        "tree": self.summary(owned, now) if owned else None,
                        "canCreateTree": not ptr
                        and now
                        < datetime.fromisoformat(self.season["acceptingWishesUntil"]),
                        "ornaments": self.wishes.listing(owned, now, owner=True)
                        if owned
                        else [],
                        "nextCursor": None,
                    }
                if (method, path) == ("POST", "/v1/trees"):
                    return self.command(uid, None, False, body, key, now)
                attachment = re.fullmatch(
                    r"/v1/trees/([a-f0-9]{32})/wishes/([a-f0-9]{32})/attachments/([a-f0-9]{64})(/content)?",
                    path,
                )
                if media and method == "GET" and attachment:
                    tree = self.owned(uid, attachment[1])
                    detail = self.wishes.read(tree, attachment[2], now, None)
                    descriptor = next(
                        (
                            a
                            for a in detail.get("attachments", [])
                            if a["id"] == attachment[3]
                        ),
                        None,
                    )
                    if not descriptor:
                        raise Problem()
                    if not attachment[4]:
                        expiry = int(now.timestamp()) + 60
                        expires_at = stamp(datetime.fromtimestamp(expiry, UTC))
                        if media.s3 is not None:
                            meta = self.db.get(("MEDIA#" + attachment[3], "META"))
                            if not meta or meta.get("wishId") != attachment[2]:
                                raise Problem()
                            return {
                                "readUrl": media.read_url(
                                    attachment[3],
                                    descriptor["mediaType"],
                                    expiry - int(now.timestamp()),
                                ),
                                "expiresAt": expires_at,
                            }
                        signature = self.digest("read", uid, path, str(expiry))
                        return {
                            "readUrl": f"{path}/content?until={expiry}&sig={signature}",
                            "expiresAt": expires_at,
                        }
                    if media.s3 is not None:
                        raise Problem()
                    until = query.get("until", "")
                    if (
                        not re.fullmatch(r"[0-9]{1,12}", until)
                        or int(until) <= now.timestamp()
                        or query.get("sig")
                        != self.digest(
                            "read", uid, path.removesuffix("/content"), until
                        )
                    ):
                        raise Problem()
                    pk = "MEDIA#" + attachment[3]
                    meta, blob = self.db.snapshot(((pk, "META"), (pk, "CLEAN")))
                    if not meta or not blob or meta["wishId"] != attachment[2]:
                        raise Problem()
                    return {"_binary": blob["bytes"], "_mime": descriptor["mediaType"]}
                wish = re.fullmatch(
                    r"/v1/trees/([a-f0-9]{32})/wishes/([a-f0-9]{32})(/read)?", path
                )
                if wish and (method, wish[3]) in (("GET", None), ("POST", "/read")):
                    require(not body)
                    return self.wishes.read(
                        self.owned(uid, wish[1]), wish[2], now, key if wish[3] else None
                    )
                removal = re.fullmatch(
                    r"/v1/trees/([a-f0-9]{32})/ornaments/([a-f0-9]{32})", path
                )
                if removal and method == "DELETE":
                    return self.wishes.remove(
                        self.owned(uid, removal[1]), removal[2], if_match
                    )
                match = re.fullmatch(
                    r"/v1/trees/([a-f0-9]{32})(/links(?:/revoke)?)?", path
                )
                if match:
                    tid, suffix = match.groups()
                    if method == "POST" and suffix:
                        return self.command(
                            uid, tid, suffix.endswith("revoke"), body, key, now
                        )
                    if method == "PATCH" and not suffix:
                        tree = self.owned(uid, tid)
                        fields(body, "styleId expectedVersion", "appearance")
                        version(body, tree)
                        require(body["styleId"] in self.policy["supportedTreeStyles"])
                        tree["styleId"] = body["styleId"]
                        if "appearance" in body:
                            tree["appearance"] = appearance(body["appearance"])
                        self.db.commit(
                            {("TREE#" + tid, "META"): (tree["revision"], tree)}
                        )
                        tree["revision"] += 1
                        return self.summary(tree, now)
                raise Problem()
            except Conflict:
                time.sleep(0.005 * (attempt + 1))
        raise Problem(409, "VERSION_CONFLICT")
