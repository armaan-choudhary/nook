"""Private draw transitions and single-member projections. Never serialize the aggregate."""

from datetime import datetime
from uuid import uuid4

from .matching import DrawImpossible, Limits, Paused, draw, repair
from .storage import Conflict, Record, Store
from .validation import Problem, require, version


def limits(group: Record) -> Limits:
    policy = group["policy"]
    return Limits(
        policy["minExchangeMembers"],
        policy["maxExchangeMembers"],
        policy.get("minRemaining", 3),
    )


def phase(group: Record, now: datetime) -> str:
    stored = str(group["phase"])
    if stored == "drawn" and now >= datetime.fromisoformat(group["revealAt"]):
        return "revealed"
    return stored


def exclusions(group: Record) -> list[tuple[str, str]]:
    return [(p["aRosterId"], p["bRosterId"]) for p in group["exclusions"]]


def new_edge(target: str, *, review: bool) -> Record:
    return {
        "target": target,
        "revision": uuid4().hex,
        "locked": False,
        "purchased": False,
        "needsReview": review,
    }


def first_draw(group: Record) -> None:
    members = [m["id"] for m in group["members"].values()]
    policy = limits(group)
    require(policy.min_initial <= len(members) <= policy.max_members)
    try:
        result = draw(members, exclusions(group), limits=policy)
    except DrawImpossible as exc:
        raise Problem(422, "DRAW_IMPOSSIBLE") from exc
    group["edges"] = {
        giver: new_edge(target, review=False) for giver, target in result.pairs.items()
    }
    group.update(phase="drawn", active=False, epoch=group["epoch"] + 1)


def withdraw(group: Record, uid: str) -> None:
    """Compute before deleting the member or changing exclusions."""
    edges = group["edges"]
    locks = {giver for giver, e in edges.items() if e["locked"] or e["purchased"]}
    result = repair(
        [m["id"] for m in group["members"].values()],
        {g: e["target"] for g, e in edges.items()},
        group["members"][uid]["id"],
        exclusions(group),
        locked=locks,
        limits=limits(group),
    )
    if isinstance(result, Paused):
        # These commitments have no usable revisions and no participant read path.
        group["commitments"] = {
            g: {"target": edges[g]["target"], "purchased": edges[g]["purchased"]}
            for g in locks
        }
        del group["edges"]
        group["phase"] = "paused"
        return
    group["edges"] = {
        g: new_edge(r, review=True) if g in result.changed else edges[g]
        for g, r in result.pairs.items()
    }


def edge(group: Record, uid: str) -> Record:
    if group["phase"] == "paused":
        raise Problem(409, "GROUP_PAUSED")
    if group["phase"] != "drawn" or uid not in group["members"]:
        raise Problem()
    return dict(group["edges"][group["members"][uid]["id"]])


def shopping(group: Record, uid: str, action: str, body: Record) -> None:
    current = edge(group, uid)
    if body["assignmentRevision"] != current["revision"]:
        raise Problem(409, "ASSIGNMENT_CHANGED")
    version(body, group)
    if action == "lock":
        require(not current["locked"])
        current.update(locked=True, needsReview=False)
    elif action == "purchase":
        require(current["locked"] and not current["purchased"])
        current["purchased"] = True
    else:
        raise Problem()
    group["edges"][group["members"][uid]["id"]] = current


def display_name(group: Record, mid: str) -> str:
    return next(
        str(m["displayName"]) for m in group["members"].values() if m["id"] == mid
    )


def card(db: Store, group: Record, uid: str) -> Record:
    target = edge(group, uid)["target"]
    pk = "EX#" + group["id"]
    current, items = db.snapshot(((pk, "STATE"), (pk, "LIST#" + target)))
    if not current:
        raise Problem()
    if current["revision"] != group["revision"]:
        raise Conflict
    own = edge(current, uid)
    if not items or own["target"] != target:
        raise Problem()
    return {
        "assignmentRevision": own["revision"],
        "recipientDisplayName": display_name(current, target),
        "recipientWishlist": {key: items[key] for key in ("ideas", "dislikes", "city")},
        "locked": own["locked"],
        "purchased": own["purchased"],
        "needsReview": own["needsReview"],
        "groupVersion": current["revision"],
    }


def reveal(group: Record, uid: str, now: datetime) -> Record:
    edge(group, uid)
    if phase(group, now) != "revealed":
        raise Problem(423, "SEALED")
    mid = group["members"][uid]["id"]
    giver = next(g for g, e in group["edges"].items() if e["target"] == mid)
    return {
        "giverDisplayName": display_name(group, giver),
        "revealAt": group["revealAt"],
    }
