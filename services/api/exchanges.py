"""Private Secret Santa groups. Membership pointers locate state but never grant access."""

import json
import re
from collections.abc import Callable
from datetime import datetime
from uuid import uuid4
from zoneinfo import available_timezones

from . import assignments
from .matching import InvalidDraw, Limits, normalize_exclusions
from .storage import Conflict, Key, Record, Store, Writes
from .validation import Problem, fields, label, require, version

ZONES = available_timezones()
GIFTS = ("cranberry", "pine", "frost", "lilac", "kraft")


def instant(value: str) -> datetime:
    require(
        isinstance(value, str)
        and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z", value)
    )
    try:
        return datetime.fromisoformat(value)
    except ValueError as exc:
        raise Problem(422, "INVALID_INPUT") from exc


def state_key(eid: str) -> Key:
    return "EX#" + eid, "STATE"


def pointer(uid: str, eid: str) -> Key:
    return "USER#" + uid, "MEMBER#" + eid


def wishlist_key(eid: str, mid: str) -> Key:
    return "EX#" + eid, "LIST#" + mid


def pick(row: Record, names: str) -> Record:
    return {k: row[k] for k in names.split() if k in row}


def role(group: Record, uid: str) -> str:
    return "host" if uid == group["host"] else "member"


def summary(group: Record, uid: str, now: datetime) -> Record:
    return {
        **pick(
            group, "id seasonId name giftStyleId phase budgetMinor currency revealAt"
        ),
        "role": role(group, uid),
        "phase": assignments.phase(group, now),
        "needsReview": group["phase"] == "drawn"
        and assignments.edge(group, uid)["needsReview"],
        "version": group["revision"],
    }


def detail(group: Record, uid: str, now: datetime) -> Record:
    phase = assignments.phase(group, now)
    actions = [] if phase == "revealed" else ["leave"]
    joining = phase == "open" and now < instant(group["joinUntil"])
    if uid == group["host"]:
        if phase in ("open", "paused"):
            actions.append("end")
        if joining:
            actions.append("invite")
        if joining and group["active"]:
            actions.append("revokeInvite")
        if phase == "open" and now < instant(group["revealAt"]):
            actions.append("editRules")
            if len(group["members"]) >= group["policy"]["minExchangeMembers"]:
                actions.append("draw")
    if phase in ("open", "drawn") and now < instant(group["revealAt"]):
        actions.append("editWishlist")
    if phase in ("drawn", "revealed"):
        actions.append("viewAssignment")
        own = assignments.edge(group, uid)
        if phase == "revealed":
            actions.append("reveal")
        elif not own["locked"]:
            actions.append("lock")
        elif not own["purchased"]:
            actions.append("purchase")
    roster = [
        {
            "rosterId": member["id"],
            "displayName": member["displayName"],
            "role": role(group, user),
            "isSelf": user == uid,
        }
        for user, member in group["members"].items()
    ]
    return {
        **pick(
            summary(group, uid, now),
            "id seasonId name phase budgetMinor currency revealAt role needsReview version",
        ),
        **pick(group, "challenge timeZone joinUntil"),
        "shareActive": joining and group["active"],
        "allowedActions": actions,
        "roster": roster,
    }


def add_member(group: Record, uid: str, name: str, writes: Writes) -> None:
    mid = uuid4().hex
    group["members"][uid] = {
        "id": mid,
        "displayName": name,
        "order": group["nextOrder"],
    }
    group["nextOrder"] += 1
    writes[pointer(uid, group["id"])] = (
        0,
        {"id": group["id"], "member": mid, "seasonId": group["seasonId"]},
    )
    writes[wishlist_key(group["id"], mid)] = (
        0,
        {"ideas": "", "dislikes": "", "city": ""},
    )


class Exchanges:
    def __init__(
        self, db: Store, policy: Record, origin: str, digest: Callable[..., str]
    ):
        self.db = db
        self.policy = policy
        self.origin = origin
        self.digest = digest

    def receipt(
        self,
        uid: str,
        action: str,
        key: str,
        body: Record,
        now: datetime,
        writes: Writes,
    ) -> tuple[str, Record | None]:
        require(isinstance(key, str) and re.fullmatch(r"[!-~]{1,128}", key))
        scope = self.digest("exchange", uid, action, key)
        rk = ("REQUEST#" + uid, "OP#" + scope)
        old = self.db.get(rk)
        fingerprint = self.digest("payload", json.dumps(body, sort_keys=True))
        if old and old["expiresAtEpoch"] > now.timestamp():
            if old["fingerprint"] != fingerprint:
                raise Problem(409, "KEY_REUSED")
            return scope, old
        receipt: Record = {
            "fingerprint": fingerprint,
            "expiresAtEpoch": int(now.timestamp()) + 86400,
        }
        writes[rk] = (old["revision"] if old else 0, receipt)
        return scope, None

    def state(self, eid: str, uid: str | None = None) -> Record:
        group = self.db.get(state_key(eid))
        if (
            not group
            or group["phase"] == "ended"
            or (uid and uid not in group["members"])
        ):
            raise Problem()
        return group

    def create(
        self, uid: str, name: str, body: Record, key: str, now: datetime
    ) -> Record:
        writes: Writes = {}
        scope, prior = self.receipt(uid, "create", key, body, now, writes)
        if prior:
            return summary(self.state(prior["eid"], uid), uid, now)
        fields(
            body,
            "seasonId name budgetMinor currency timeZone joinUntil revealAt",
            "challenge",
        )
        require(
            body["seasonId"] == self.policy["season"]["id"]
            and body["currency"] in self.policy["supportedCurrencies"]
        )
        require(
            type(body["budgetMinor"]) is int and 0 <= body["budgetMinor"] <= 2**53 - 1
        )
        require(isinstance(body["timeZone"], str) and body["timeZone"] in ZONES)
        require(now < instant(body["joinUntil"]) <= instant(body["revealAt"]))
        eid = uuid4().hex
        group: Record = {
            **body,
            "name": label(body["name"], 80),
            "id": eid,
            "host": uid,
            "members": {},
            "nextOrder": 1,
            "active": False,
            "epoch": 0,
            "phase": "open",
            "exclusions": [],
            "revision": 1,
            "giftStyleId": GIFTS[int(eid[:4], 16) % len(GIFTS)],
            "policy": {
                **pick(self.policy["limits"], "minExchangeMembers maxExchangeMembers"),
                "minRemaining": Limits().min_remaining,
            },
        }
        if "challenge" in body:
            group["challenge"] = label(body["challenge"], 100)
        add_member(group, uid, name, writes)
        writes[state_key(eid)] = (0, group)
        receipt = writes[("REQUEST#" + uid, "OP#" + scope)][1]
        assert receipt is not None
        receipt["eid"] = eid
        self.db.commit(writes)
        return summary(group, uid, now)

    def listing(self, uid: str, query: Record, now: datetime) -> Record:
        results = []
        for ptr in self.db.query("USER#" + uid, "MEMBER#"):
            if ptr["seasonId"] != query["seasonId"]:
                continue
            group = self.db.get(state_key(ptr["id"]))
            if (
                group
                and group["phase"] != "ended"
                and group["members"].get(uid, {}).get("id") == ptr["member"]
            ):
                results.append(summary(group, uid, now))
        return {"exchanges": results, "nextCursor": None}

    def invited(self, token: str, now: datetime) -> Record:
        if not isinstance(token, str) or not re.fullmatch("[0-9a-f]{64}", token):
            raise Problem()
        link = self.db.get(("LINK#" + self.digest("link", token), "META"))
        if not link or link["purpose"] != "exchange":
            raise Problem()
        group = self.state(link["eid"])
        if (
            group["phase"] != "open"
            or not group["active"]
            or link["epoch"] != group["epoch"]
            or now >= instant(group["joinUntil"])
        ):
            raise Problem()
        return group

    def preview(self, body: Record, now: datetime) -> Record:
        fields(body, "token")
        group = self.invited(body["token"], now)
        return {
            **pick(group, "name challenge budgetMinor currency joinUntil revealAt"),
            "exchangeId": group["id"],
            "canJoin": len(group["members"]) < group["policy"]["maxExchangeMembers"],
        }

    def join(
        self, uid: str, body: Record, key: str, clock: Callable[[], datetime]
    ) -> Record:
        fields(body, "token displayName")
        name = label(body["displayName"], 40)
        group = self.invited(body["token"], clock())
        eid = group["id"]
        writes: Writes = {}
        _, prior = self.receipt(uid, "join/" + eid, key, body, clock(), writes)
        if prior:
            return summary(self.state(eid, uid), uid, clock())
        if uid in group["members"]:
            self.db.commit(writes, check=(state_key(eid), group["revision"]))
            return summary(group, uid, clock())
        if len(group["members"]) >= group["policy"]["maxExchangeMembers"]:
            raise Problem(422, "LIMIT_REACHED")
        add_member(group, uid, name, writes)
        if clock() >= instant(group["joinUntil"]):
            raise Problem()
        self.save(group, writes)
        return summary(group, uid, clock())

    def save(self, group: Record, writes: Writes) -> None:
        writes[state_key(group["id"])] = (group["revision"], group)
        self.db.commit(writes)
        group["revision"] += 1

    def links(
        self,
        group: Record,
        uid: str,
        body: Record,
        key: str,
        revoke: bool,
        now: datetime,
    ) -> Record:
        fields(body, "expectedVersion")
        eid = group["id"]
        writes: Writes = {}
        scope, prior = self.receipt(
            uid, ("revoke/" if revoke else "issue/") + eid, key, body, now, writes
        )
        expiry = instant(group["joinUntil"])
        if now >= expiry:
            raise Problem()
        if prior:
            if prior["epoch"] > group["epoch"]:
                raise Conflict
            if prior["epoch"] != group["epoch"]:
                raise Problem(409, "VERSION_CONFLICT")
        else:
            version(body, group)
            group["epoch"] += 1
            group["active"] = not revoke
            receipt = writes[("REQUEST#" + uid, "OP#" + scope)][1]
            assert receipt is not None
            receipt.update(epoch=group["epoch"], version=group["revision"] + 1)
        token = self.digest("exchange-invite", eid, str(group["epoch"]), scope)
        if not prior:
            if not revoke:
                writes[("LINK#" + self.digest("link", token), "META")] = (
                    0,
                    {
                        "purpose": "exchange",
                        "eid": eid,
                        "epoch": group["epoch"],
                        "expiresAtEpoch": int(expiry.timestamp()) + 1,
                    },
                )
            self.save(group, writes)
        ver = prior["version"] if prior else group["revision"]
        if revoke:
            return {"shareActive": False, "version": ver}
        return {
            "version": ver,
            "shareUrl": self.origin + "/exchange/join#token=" + token,
            "expiresAt": group["joinUntil"],
        }

    def wishlist(
        self, group: Record, uid: str, method: str, body: Record, now: datetime
    ) -> Record:
        eid = group["id"]
        row_key = wishlist_key(eid, group["members"][uid]["id"])
        row = self.db.get(row_key)
        if not row:
            raise Problem()
        if method == "PUT":
            if group["phase"] == "paused":
                raise Problem(409, "GROUP_PAUSED")
            if now >= instant(group["revealAt"]):
                raise Problem()
            fields(body, "ideas dislikes city expectedVersion")
            version(body, row)
            for field in ("ideas", "dislikes", "city"):
                value = body[field]
                require(
                    isinstance(value, str)
                    and len(value) <= (100 if field == "city" else 1000)
                )
                row[field] = "\n".join(
                    label(line, 1000, True) for line in value.splitlines()
                )
            row["notify"] = [uid]
            if group["phase"] == "drawn":
                row["notify"].extend(
                    member
                    for member, entry in group["members"].items()
                    if group["edges"][entry["id"]]["target"]
                    == group["members"][uid]["id"]
                )
            self.db.commit(
                {row_key: (row["revision"], row)},
                check=(state_key(eid), group["revision"]),
            )
            row["revision"] += 1
        return {**pick(row, "ideas dislikes city"), "version": row["revision"]}

    def rules(self, group: Record, method: str, body: Record, now: datetime) -> Record:
        if method == "PUT":
            if now >= instant(group["revealAt"]):
                raise Problem()
            fields(body, "exclusions expectedVersion")
            version(body, group)
            require(isinstance(body["exclusions"], list))
            ids = {m["id"] for m in group["members"].values()}
            requested = []
            for pair in body["exclusions"]:
                require(isinstance(pair, dict))
                fields(pair, "aRosterId bRosterId")
                requested.append((pair["aRosterId"], pair["bRosterId"]))
            try:
                pairs = normalize_exclusions(ids, requested)
            except InvalidDraw as exc:
                raise Problem(422, "INVALID_INPUT") from exc
            group["exclusions"] = [
                {"aRosterId": a, "bRosterId": b} for a, b in sorted(pairs)
            ]
            self.save(group, {})
        return {"exclusions": group["exclusions"], "version": group["revision"]}

    def depart(
        self,
        eid: str,
        uid: str,
        end: bool,
        body: Record,
        key: str,
        clock: Callable[[], datetime],
    ) -> Record:
        writes: Writes = {}
        scope, prior = self.receipt(
            uid, ("end/" if end else "leave/") + eid, key, body, clock(), writes
        )
        if prior:
            return dict(prior["result"])
        group = self.state(eid, uid)
        fields(body, "expectedVersion confirm" if end else "expectedVersion")
        if end:
            if group["host"] != uid:
                raise Problem()
            require(body["confirm"] is True)
        version(body, group)
        drawn = group["phase"] == "drawn"
        if drawn:
            if end or assignments.phase(group, clock()) == "revealed":
                raise Problem()
            assignments.withdraw(group, uid)
        if end:
            group.pop("commitments", None)
        members = group["members"]
        for user in list(members) if end else [uid]:
            mid = members.pop(user)["id"]
            wk = wishlist_key(eid, mid)
            row = self.db.get(wk)
            if not row:
                raise Conflict
            writes[wk] = (row["revision"], None)
            # Membership pointer rows are immutable once written; delete at revision 1.
            writes[pointer(user, eid)] = (1, None)
            group["exclusions"] = [
                p for p in group["exclusions"] if mid not in p.values()
            ]
        if group["host"] == uid:
            group["active"] = False
            group["epoch"] += 1
            if members:
                group["host"] = min(
                    members, key=lambda u: (members[u]["order"], members[u]["id"])
                )
            else:
                group.update(phase="ended", host=None)
                group.pop("commitments", None)
        result = (
            {"phase": "ended", "version": group["revision"] + 1}
            if end
            else {"left": True}
        )
        receipt = writes[("REQUEST#" + uid, "OP#" + scope)][1]
        assert receipt is not None
        receipt["result"] = result
        if drawn and clock() >= instant(group["revealAt"]):
            raise Problem()
        self.save(group, writes)
        return result

    def command(
        self,
        eid: str,
        uid: str,
        action: str,
        body: Record,
        key: str,
        clock: Callable[[], datetime],
    ) -> Record:
        fields(
            body,
            "expectedVersion"
            if action == "draw"
            else "expectedVersion assignmentRevision",
        )
        writes: Writes = {}
        group = self.state(eid, uid)
        scope, prior = self.receipt(uid, action + "/" + eid, key, body, clock(), writes)
        if prior:
            # A concurrent commit may have published this receipt since the first read.
            group = self.state(eid, uid)
        if action == "draw":
            if uid != group["host"]:
                raise Problem()
            if prior:
                if group["phase"] != "drawn":
                    raise Problem()
                return dict(prior["result"])
            version(body, group)
            if group["phase"] != "open" or clock() >= instant(group["revealAt"]):
                raise Problem()
            assignments.first_draw(group)
            result = {"phase": "drawn", "version": group["revision"] + 1}
            receipt = writes[("REQUEST#" + uid, "OP#" + scope)][1]
            assert receipt is not None
            receipt["result"] = result
        else:
            if prior:
                if (
                    assignments.edge(group, uid)["revision"]
                    != body["assignmentRevision"]
                ):
                    raise Problem(409, "ASSIGNMENT_CHANGED")
                return assignments.card(self.db, group, uid)
            assignments.shopping(group, uid, action, body)
        if clock() >= instant(group["revealAt"]):
            raise Problem()
        self.save(group, writes)
        if action == "draw":
            return result
        return assignments.card(self.db, group, uid)

    def dispatch(
        self,
        method: str,
        path: str,
        uid: str,
        body: Record,
        key: str,
        clock: Callable[[], datetime],
    ) -> Record:
        if method == "POST" and path == "/v1/exchanges/join":
            return self.join(uid, body, key, clock)
        match = re.fullmatch(
            r"/v1/exchanges/([a-f0-9]{32})(?:/(links(?:/revoke)?|rules|wishlist|leave|end|draw|assignment|lock|purchase|reveal))?",
            path,
        )
        if not match:
            raise Problem()
        eid, action = match.groups()
        if method == "POST" and action in ("leave", "end"):
            return self.depart(eid, uid, action == "end", body, key, clock)
        if method == "POST" and action in ("draw", "lock", "purchase"):
            return self.command(eid, uid, action, body, key, clock)
        group = self.state(eid, uid)
        now = clock()
        if not action and method == "GET":
            return detail(group, uid, now)
        if action == "assignment" and method == "GET":
            return assignments.card(self.db, group, uid)
        if action == "reveal" and method == "GET":
            return assignments.reveal(group, uid, now)
        if action == "wishlist" and method in ("GET", "PUT"):
            return self.wishlist(group, uid, method, body, now)
        if group["host"] != uid or group["phase"] != "open":
            raise Problem()
        if action == "rules" and method in ("GET", "PUT"):
            return self.rules(group, method, body, now)
        if action in ("links", "links/revoke") and method == "POST":
            return self.links(group, uid, body, key, action == "links/revoke", now)
        raise Problem()
