"""Private, revision-bound exchange conversations. No actor IDs on the wire."""

from datetime import datetime
from uuid import uuid4

from .assignments import phase
from .storage import Conflict, Record, Store
from .validation import Problem, fields, label, require

ROLES = ("giving", "receiving")


def resolve(group: Record, uid: str, role: str, now: datetime) -> str:
    if role not in ROLES or uid not in group["members"] or phase(group, now) != "drawn":
        raise Problem()
    mid = group["members"][uid]["id"]
    for giver, edge in group["edges"].items():
        if (giver if role == "giving" else edge["target"]) == mid:
            return str(edge["revision"])
    raise Problem()


def conversation(
    db: Store,
    group: Record,
    uid: str,
    role: str,
    now: datetime,
    body: Record | None,
    key: str = "",
) -> Record:
    revision = resolve(group, uid, role, now)
    state = ("EX#" + group["id"], "STATE")
    address = ("THREAD#" + revision, "MESSAGES")
    current, stored = db.snapshot((state, address))
    if not current or current["revision"] != group["revision"]:
        raise Conflict
    row = stored or {
        "revision": 0,
        "messages": [],
        "muted": [],
        "reports": [],
        "keys": {},
        "counts": {},
        "expiresAtEpoch": int(datetime.fromisoformat(group["revealAt"]).timestamp()),
    }
    if body is not None:
        fields(body, "revision action", "text messageId")
        if body["revision"] != revision:
            raise Problem(409, "ASSIGNMENT_CHANGED")
        require(
            isinstance(key, str)
            and key.isascii()
            and key.isprintable()
            and 0 < len(key) <= 128
        )
        action = body["action"]
        changed = True
        if action == "send":
            fields(body, "revision action text")
            text = label(body["text"], 300)
            previous = row["keys"].get(role + ":" + key)
            if previous is not None:
                changed = False
                if row["messages"][previous]["text"] != text:
                    raise Problem(409, "KEY_REUSED")
            else:
                if len(row["messages"]) >= 60:
                    raise Problem(422, "LIMIT_REACHED")
                minute = int(now.timestamp()) // 60
                bucket = row["counts"].get(role, {})
                count = bucket["count"] if bucket.get("minute") == minute else 0
                if count >= 6:
                    raise Problem(429, "RATE_LIMITED", 60 - int(now.timestamp()) % 60)
                row["counts"][role] = {"minute": minute, "count": count + 1}
                row["keys"][role + ":" + key] = len(row["messages"])
                row["messages"].append({"id": uuid4().hex, "role": role, "text": text})
        elif action in ("mute", "unmute"):
            fields(body, "revision action")
            changed = (role in row["muted"]) != (action == "mute")
            row["muted"] = [r for r in row["muted"] if r != role] + (
                [role] if action == "mute" else []
            )
        elif action == "report":
            fields(body, "revision action messageId")
            target = body["messageId"]
            require(
                any(m["id"] == target and m["role"] != role for m in row["messages"])
            )
            changed = target not in row["reports"]
            if changed:
                row["reports"].append(target)
        else:
            raise Problem(422, "INVALID_INPUT")
    if body is not None and changed:
        # Only the participants on this exact edge can receive a hint.
        row["notify"] = [
            member
            for member in group["members"]
            if any(resolve(group, member, r, now) == revision for r in ROLES)
        ]
        db.commit({address: (row["revision"], row)}, check=(state, group["revision"]))
    muted = role in row["muted"]
    return {
        "revision": revision,
        "muted": muted,
        "messages": [
            {"id": m["id"], "mine": m["role"] == role, "text": m["text"]}
            for m in row["messages"]
            if m["role"] == role or (not muted and m["id"] not in row["reports"])
        ],
    }


def mailbox(db: Store, uid: str, now: datetime) -> Record:
    events = []
    for ptr in db.query("USER#" + uid, "MEMBER#"):
        eid = ptr["id"]
        group = db.get(("EX#" + eid, "STATE"))
        if (
            not group
            or phase(group, now) != "drawn"
            or group["members"].get(uid, {}).get("id") != ptr["member"]
        ):
            continue
        for role in ROLES:
            thread = conversation(db, group, uid, role, now, None)
            incoming = [m for m in thread["messages"] if not m["mine"]]
            if incoming:
                events.append({"exchangeId": eid, "role": role, "count": len(incoming)})
    return {"events": events}
