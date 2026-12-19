from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import pytest
from test_exchanges import EX, group

NAMES = ("Aanya", "Kabir", "Meher", "Dev", "Riya", "Ishaan")
ACCOUNTS = {name: name for name in NAMES[1:]}
REVEAL = datetime.fromisoformat(EX["revealAt"])


def setup(exchange_api, size=6):
    call = exchange_api(extra_accounts=ACCOUNTS)
    call("PATCH", "/me", {"expectedVersion": 1, "displayName": "Aanya"})
    url, token = group(call)
    for name in NAMES[1:size]:
        call(
            "POST",
            "/exchanges/join",
            {"displayName": name, "token": token},
            "join",
            user=name,
        )
    return call, url, token


def user(name):
    return "alice" if name == "Aanya" else name


def card(call, url, name):
    return call("GET", url + "/assignment", user=user(name))


def shop(call, url, name, action, key, status=200, previous=None):
    old = previous or card(call, url, name)
    return call(
        "POST",
        url + "/" + action,
        {
            "expectedVersion": old["groupVersion"],
            "assignmentRevision": old["assignmentRevision"],
        },
        key,
        user=user(name),
        status=status,
    )


def test_concurrent_draw(store, exchange_api):
    call, url, token = setup(exchange_api)
    body = {"expectedVersion": 7}
    call("POST", url + "/draw", body, "bad", user="Kabir", status=404)

    def attempt(i):
        return call("POST", url + "/draw", body, str(i), status=(200, 409))

    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(attempt, range(4)))
    win = {"phase": "drawn", "version": 8}
    assert results.count(win) == 1
    assert call("POST", url + "/draw", body, str(results.index(win))) == win
    call("POST", "/exchange-previews", {"token": token}, status=404)
    call(
        "POST",
        "/exchanges/join",
        {"displayName": "late", "token": token},
        "late",
        user="bob",
        status=404,
    )
    call("GET", url + "/assignment", user="bob", status=404)
    cards = [card(call, url, name) for name in NAMES]
    assert {c["recipientDisplayName"] for c in cards} == set(NAMES)
    for name, c in zip(NAMES, cards, strict=True):
        assert c["recipientDisplayName"] != name
        assert set(c) == {
            "assignmentRevision",
            "recipientDisplayName",
            "recipientWishlist",
            "locked",
            "purchased",
            "needsReview",
            "groupVersion",
        }
    assert "edges" not in call("GET", url)


@pytest.fixture
def scenario(store, exchange_api):
    # Inject only the documented fictional pairings into the isolated test store.
    call, url, token = setup(exchange_api)
    ids = {r["displayName"]: r["rosterId"] for r in call("GET", url)["roster"]}
    call(
        "PUT",
        url + "/rules",
        {
            "expectedVersion": 7,
            "exclusions": [{"aRosterId": ids["Aanya"], "bRosterId": ids["Meher"]}],
        },
    )
    call("POST", url + "/draw", {"expectedVersion": 8}, "draw")
    key = ("EX#" + url.split("/")[-1], "STATE")
    state = store.get(key)
    for giver, target in zip(NAMES, NAMES[1:] + NAMES[:1], strict=True):
        state["edges"][ids[giver]]["target"] = ids[target]
    store.commit({key: (state["revision"], state)})
    return call, url, token


def test_repair_and_stale_assignment(scenario):
    call, url, token = scenario
    for name in ("Meher", "Riya", "Ishaan"):
        shop(call, url, name, "lock", "lock")
    shop(call, url, "Meher", "purchase", "paid")
    old = {n: card(call, url, n) for n in NAMES}
    call(
        "POST",
        url + "/leave",
        {"expectedVersion": old["Kabir"]["groupVersion"]},
        "leave",
        user="Kabir",
    )
    call("GET", url + "/assignment", user="Kabir", status=404)
    call("GET", url + "/wishlist", user="Kabir", status=404)
    call("POST", "/exchange-previews", {"token": token}, user="", status=404)
    for key in ("join", "retry-after-repair"):
        call(
            "POST",
            "/exchanges/join",
            {"displayName": "Kabir", "token": token},
            key,
            user="Kabir",
            status=404,
        )
    for name in ("Meher", "Riya", "Ishaan"):
        current = card(call, url, name)
        assert (
            current["assignmentRevision"] == old[name]["assignmentRevision"]
            and current["locked"]
        )
    assert card(call, url, "Meher")["purchased"]
    for name, target in (("Aanya", "Riya"), ("Dev", "Meher")):
        current = card(call, url, name)
        assert current["recipientDisplayName"] == target and current["needsReview"]
        assert current["assignmentRevision"] != old[name]["assignmentRevision"]
        for action in ("purchase", "lock"):
            assert (
                shop(call, url, name, action, "stale", 409, old[name])["error"]["code"]
                == "ASSIGNMENT_CHANGED"
            )
    assert call("GET", "/me/exchanges")["exchanges"][0]["needsReview"]
    assert not shop(call, url, "Aanya", "lock", "new")["needsReview"]


def test_impossible_draw_stays_open(store, exchange_api):
    call, url, _ = setup(exchange_api, 4)
    ids = [r["rosterId"] for r in call("GET", url)["roster"]]
    call(
        "PUT",
        url + "/rules",
        {
            "exclusions": [{"aRosterId": ids[0], "bRosterId": r} for r in ids[1:]],
            "expectedVersion": 5,
        },
    )
    assert (
        call("POST", url + "/draw", {"expectedVersion": 6}, "bad", status=422)["error"][
            "code"
        ]
        == "DRAW_IMPOSSIBLE"
    )
    detail = call("GET", url)
    assert (
        detail["phase"] == "open" and detail["version"] == 6 and detail["shareActive"]
    )
    call("GET", url + "/assignment", status=404)
    exchange_api(REVEAL)(
        "POST", url + "/draw", {"expectedVersion": 6}, "late", status=404
    )


@pytest.mark.parametrize("giver", ["Aanya", "Kabir"])
def test_incident_lock_pauses_and_closes(store, exchange_api, scenario, giver):
    call, url, _ = scenario
    locked = shop(call, url, giver, "lock", "lock")
    call(
        "POST",
        url + "/leave",
        {"expectedVersion": locked["groupVersion"]},
        "leave",
        user="Kabir",
    )
    detail = call("GET", url)
    assert detail["phase"] == "paused" and set(detail["allowedActions"]) == {
        "leave",
        "end",
    }
    call("GET", url + "/assignment", user="Kabir", status=404)
    assert (
        call("GET", url + "/assignment", status=409)["error"]["code"] == "GROUP_PAUSED"
    )
    shop(call, url, "Aanya", "purchase", "buy", 409, locked)
    exchange_api(REVEAL)("GET", url + "/reveal", status=409)
    call(
        "PUT",
        url + "/wishlist",
        {"ideas": "a", "city": "", "dislikes": "", "expectedVersion": 1},
        status=409,
    )
    call(
        "POST",
        url + "/leave",
        {"expectedVersion": detail["version"]},
        "later",
        user="Meher",
    )
    call(
        "POST",
        url + "/end",
        {"expectedVersion": detail["version"] + 1, "confirm": True},
        "end",
    )
    call("GET", url + "/assignment", status=404)
    assert not call("GET", "/me/exchanges")["exchanges"]


def test_reveal_and_shopping(store, exchange_api, scenario):
    call, url, _ = scenario
    before = card(call, url, "Aanya")
    shop(call, url, "Aanya", "purchase", "early", 422, before)
    locked = shop(call, url, "Aanya", "lock", "lock")
    assert locked == shop(call, url, "Aanya", "lock", "lock", previous=before)
    paid = shop(call, url, "Aanya", "purchase", "pay")
    assert paid["locked"] and paid["purchased"]
    assert paid == shop(call, url, "Aanya", "purchase", "pay", previous=locked)
    assert (
        exchange_api(REVEAL - timedelta(milliseconds=1))(
            "GET", url + "/reveal", status=423
        )["error"]["code"]
        == "SEALED"
    )
    released = exchange_api(REVEAL, extra_accounts=ACCOUNTS)
    for name, giver in zip(NAMES, NAMES[-1:] + NAMES[:-1], strict=True):
        assert released("GET", url + "/reveal", user=user(name)) == {
            "giverDisplayName": giver,
            "revealAt": EX["revealAt"],
        }
    assert released("GET", "/me/exchanges")["exchanges"][0]["phase"] == "revealed"
    assert set(released("GET", url)["allowedActions"]) == {"viewAssignment", "reveal"}
    assert card(released, url, "Aanya")["purchased"]
    shop(released, url, "Riya", "lock", "late", 404)
    released(
        "POST",
        url + "/leave",
        {"expectedVersion": paid["groupVersion"]},
        "late",
        status=404,
    )
    released("GET", url + "/reveal", user="bob", status=404)


def race(a, b):
    with ThreadPoolExecutor(2) as pool:
        futures = [pool.submit(fn) for fn in (a, b)]
        results = [f.result() for f in futures]
    assert sum("error" not in r for r in results) == 1
    return results


def test_draw_races_join(store, exchange_api):
    call, url, token = setup(exchange_api, 4)
    race(
        lambda: call(
            "POST", url + "/draw", {"expectedVersion": 5}, "draw", status=(200, 409)
        ),
        lambda: call(
            "POST",
            "/exchanges/join",
            {"token": token, "displayName": "Extra"},
            "extra",
            user="bob",
            status=(200, 404),
        ),
    )
    detail = call("GET", url)
    assert detail["version"] == 6
    assert (detail["phase"], len(detail["roster"])) in (("open", 5), ("drawn", 4))


def test_lock_races_departure(scenario):
    call, url, _ = scenario
    old = card(call, url, "Aanya")
    version = old["groupVersion"]
    lock, leave = race(
        lambda: shop(call, url, "Aanya", "lock", "race", (200, 409), old),
        lambda: call(
            "POST",
            url + "/leave",
            {"expectedVersion": version},
            "leave",
            user="Kabir",
            status=(200, 409),
        ),
    )
    assert call("GET", url)["version"] == version + 1
    if "left" in leave:
        assert not card(call, url, "Aanya")["locked"]
        assert lock["error"]["code"] == "ASSIGNMENT_CHANGED"
    else:
        assert lock["locked"]
        call(
            "POST",
            url + "/leave",
            {"expectedVersion": version + 1},
            "retry",
            user="Kabir",
        )
        assert call("GET", url)["phase"] == "paused"


def test_serial_departures_and_minimum(scenario):
    call, url, _ = scenario
    version = call("GET", url)["version"]

    def leave(name, v):
        return call(
            "POST",
            url + "/leave",
            {"expectedVersion": v},
            "leave",
            user=user(name),
            status=(200, 409),
        )

    results = race(lambda: leave("Aanya", version), lambda: leave("Kabir", version))
    assert leave("Aanya" if "error" in results[0] else "Kabir", version + 1) == {
        "left": True
    }
    assert call("GET", url, user="Meher")["role"] == "host"
    for i, name in enumerate(["Ishaan", "Riya"], 2):
        assert leave(name, version + i) == {"left": True}
    assert call("GET", url, user="Meher")["phase"] == "paused"


def test_snapshot_revalidates_target(store, scenario, monkeypatch):
    call, url, _ = scenario
    snapshot = store.snapshot

    def change_during_read(keys):
        monkeypatch.setattr(store, "snapshot", snapshot)
        call("POST", url + "/leave", {"expectedVersion": 10}, "leave", user="Kabir")
        return snapshot(keys)

    monkeypatch.setattr(store, "snapshot", change_during_read)
    assert card(call, url, "Aanya")["recipientDisplayName"] != "Kabir"


def test_independent_exchange_reveals(exchange_api):
    call, first, _ = setup(exchange_api, 4)
    call("POST", first + "/draw", {"expectedVersion": 5}, "draw")
    second, token = group(
        call, "other", timeZone="America/New_York", revealAt="2026-12-25T05:00:00Z"
    )
    for name in NAMES[1:4]:
        call(
            "POST",
            "/exchanges/join",
            {"token": token, "displayName": name},
            "other-join",
            user=name,
        )
    call("POST", second + "/draw", {"expectedVersion": 5}, "other-draw")
    midway = exchange_api(REVEAL)
    assert midway("GET", first + "/reveal")["revealAt"] == EX["revealAt"]
    midway("GET", second + "/reveal", status=423)
    later = exchange_api(REVEAL + timedelta(hours=5))
    assert later("GET", second + "/reveal")["revealAt"] == "2026-12-25T05:00:00Z"


def test_private_threads_retire_on_repair(scenario):
    call, url, _ = scenario
    giving = url + "/threads/giving"
    receiving = url + "/threads/receiving"
    thread = call("GET", giving)
    payload = {
        "revision": thread["revision"],
        "action": "send",
        "text": "Which colour?",
    }
    sent = call("POST", giving, payload, "message")
    assert sent == call("POST", giving, payload, "message")
    assert sent["messages"][0]["mine"]
    other = call("GET", receiving, user="Kabir")
    assert other["messages"] == [{**sent["messages"][0], "mine": False}]
    assert call("GET", receiving)["messages"] == []
    assert call("GET", "/me/mailbox", user="Kabir")["events"][0]["count"] == 1
    assert call("GET", "/me/mailbox", user="Dev")["events"] == []
    call("POST", giving, payload, "wrong", user="Dev", status=409)
    call("GET", giving, user="bob", status=404)
    call("POST", receiving, {**payload, "text": "Blue"}, "reply", user="Kabir")
    assert call("GET", giving)["messages"][-1]["text"] == "Blue"
    call(
        "POST",
        url + "/leave",
        {"expectedVersion": call("GET", url)["version"]},
        "leave",
        user="Kabir",
    )
    call("GET", receiving, user="Kabir", status=404)
    call("POST", giving, payload, "message", status=409)
    assert call("GET", giving)["messages"] == []
    assert call("GET", "/me/mailbox", user="Kabir")["events"] == []


def test_thread_controls_and_quota(scenario, exchange_api):
    call, url, _ = scenario
    giving = url + "/threads/giving"
    receiving = url + "/threads/receiving"
    revision = call("GET", giving)["revision"]
    payload = {"revision": revision, "action": "send", "text": "Any preferences?"}
    first = call("POST", giving, payload, "first")
    call("POST", giving, {**payload, "text": "changed"}, "first", status=409)
    for i in range(5):
        call("POST", giving, payload, str(i))
    call("POST", giving, payload, "overflow", status=429)
    muted = call(
        "POST",
        receiving,
        {"revision": revision, "action": "mute"},
        "mute",
        user="Kabir",
    )
    assert muted["muted"] and muted["messages"] == []
    assert not call("GET", "/me/mailbox", user="Kabir")["events"]
    call(
        "POST",
        receiving,
        {"revision": revision, "action": "unmute"},
        "unmute",
        user="Kabir",
    )
    report = {
        "action": "report",
        "revision": revision,
        "messageId": first["messages"][0]["id"],
    }
    call("POST", giving, report, "self", status=422)
    assert len(call("POST", receiving, report, "flag", user="Kabir")["messages"]) == 5
    exchange_api(REVEAL)("GET", giving, status=404)
