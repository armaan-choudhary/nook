from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from conftest import CREATE

EX = {
    "seasonId": "winter-2026",
    "name": "Private group",
    "currency": "INR",
    "budgetMinor": 20000,
    "timeZone": "Asia/Kolkata",
    "challenge": " Handmade only ",
    "joinUntil": "2026-12-22T12:00:00Z",
    "revealAt": "2026-12-25T00:00:00Z",
}


def group(call, key="one", **settings):
    ex = call("POST", "/exchanges", EX | settings, key, status=201)
    url = "/exchanges/" + ex["id"]
    link = call("POST", url + "/links", {"expectedVersion": 1}, "issue")
    return url, link["shareUrl"].split("#token=")[1]


def test_join_race_and_isolation(store, exchange_api):
    call = exchange_api()
    for name in ("one", "two"):
        url, token = group(call, name)
        preview = call("POST", "/exchange-previews", {"token": token}, user="")
        assert set(preview) == {
            "exchangeId",
            "name",
            "challenge",
            "budgetMinor",
            "currency",
            "revealAt",
            "joinUntil",
            "canJoin",
        }
        assert preview["challenge"] == "Handmade only"
        call("GET", url, user="bob", status=404)
        call("POST", "/visits", {"token": token}, status=404)

        def join(i, token=token):
            return call(
                "POST",
                "/exchanges/join",
                {"token": token, "displayName": "Bob"},
                str(i),
                user="bob",
            )

        with ThreadPoolExecutor(4) as pool:
            results = list(pool.map(join, range(4)))
        assert all(r == results[0] for r in results)
        assert len(call("GET", url)["roster"]) == 2
        assert results[0]["role"] == "member"
    assert call("GET", "/me/tree", user="bob")["tree"] is None
    assert len(call("GET", "/me/exchanges", user="bob")["exchanges"]) == 2
    assert not call("GET", "/me/exchanges", user="cara")["exchanges"]
    tree = call("POST", "/trees", CREATE, "tree", status=201)
    link = call(
        "POST", "/trees/" + tree["id"] + "/links", {"expectedVersion": 1}, "share"
    )
    token = link["shareUrl"].split("=")[1]
    guest = call("POST", "/visits", {"token": token}, user="bob")
    assert "exchanges" not in guest and EX["name"] not in str(guest)
    call("POST", "/exchange-previews", {"token": token}, status=404)


def test_creation_deadlines_and_revoke(store, exchange_api):
    call = exchange_api()
    for change in [
        {"budgetMinor": True},
        {"currency": "USD"},
        {"timeZone": "bad"},
        {"challenge": "x" * 101},
        {"challenge": "<strong>Secret theme</strong>"},
        {"joinUntil": EX["revealAt"].replace("25T", "26T")},
        {"revealAt": "bad"},
        {"name": " "},
        {"giftStyleId": "fake"},
    ]:
        call("POST", "/exchanges", {**EX, **change}, "invalid", status=422)
    url, token = group(call)
    again = call("POST", "/exchanges", EX, "one", status=201)
    assert url.endswith(again["id"])
    assert "challenge" not in again and "giftStyleId" in again
    call("POST", "/exchanges", {**EX, "name": "changed"}, "one", status=409)
    assert call("GET", url)["challenge"] == "Handmade only"
    join = {"displayName": "Bob", "token": token}
    exchange_api(datetime.fromisoformat(EX["joinUntil"]))(
        "POST", "/exchanges/join", join, "join", user="bob", status=404
    )
    rotated = call("POST", url + "/links", {"expectedVersion": 2}, "rotate")
    assert rotated == call("POST", url + "/links", {"expectedVersion": 2}, "rotate")
    call("POST", "/exchanges/join", join, "join", user="bob", status=404)
    call("POST", url + "/links/revoke", {"expectedVersion": 3}, "revoke")
    call(
        "POST",
        "/exchange-previews",
        {"token": rotated["shareUrl"].split("=")[1]},
        status=404,
    )


def test_rules_and_private_lists(store, exchange_api):
    call = exchange_api()
    url, token = group(call)
    call(
        "POST",
        "/exchanges/join",
        {"token": token, "displayName": "Bob"},
        "join",
        user="bob",
    )
    detail = call("GET", url)
    a, b = detail["roster"]
    assert set(a) == {"rosterId", "displayName", "role", "isSelf"}
    pair = {"aRosterId": a["rosterId"], "bRosterId": b["rosterId"]}
    call("GET", url + "/rules", user="bob", status=404)
    call("POST", url + "/links", {"expectedVersion": 3}, "bad", user="bob", status=404)
    for bad in ["fake", a["rosterId"]]:
        call(
            "PUT",
            url + "/rules",
            {"expectedVersion": 3, "exclusions": [{**pair, "bRosterId": bad}]},
            status=422,
        )
    rules = {
        "expectedVersion": 3,
        "exclusions": [pair, {"aRosterId": b["rosterId"], "bRosterId": a["rosterId"]}],
    }
    assert len(call("PUT", url + "/rules", rules)["exclusions"]) == 1
    call("PUT", url + "/rules", rules, status=409)
    private = {
        "ideas": "Private\nideas",
        "city": "Delhi",
        "dislikes": "",
        "expectedVersion": 1,
    }
    assert call("PUT", url + "/wishlist", private, user="bob")["version"] == 2
    call("PUT", url + "/wishlist", private, user="bob", status=409)
    call("GET", url + "/wishlist", user="cara", status=404)
    assert not call("GET", url + "/wishlist")["ideas"]
    assert "Private\nideas" == call("GET", url + "/wishlist", user="bob")["ideas"]
    call("PUT", url + "/wishlist", {**private, "rosterId": b["rosterId"]}, status=422)
    assert call("GET", url)["version"] == 4
    left = call("POST", url + "/leave", {"expectedVersion": 4}, "leave")
    assert (
        left
        == call("POST", url + "/leave", {"expectedVersion": 4}, "leave")
        == {"left": True}
    )
    call("GET", url, status=404)
    assert call("GET", url, user="bob")["role"] == "host"
    assert not call("GET", url + "/rules", user="bob")["exclusions"]
    call("POST", "/exchange-previews", {"token": token}, status=404)
    end = {"expectedVersion": 5, "confirm": True}
    assert call("POST", url + "/end", end, "end", user="bob")["phase"] == "ended"
    assert not call("GET", "/me/exchanges", user="bob")["exchanges"]
    call("GET", url + "/wishlist", user="bob", status=404)


def test_leave_beats_stale_wishlist(store, exchange_api, monkeypatch):
    call = exchange_api()
    url, token = group(call)
    call(
        "POST",
        "/exchanges/join",
        {"token": token, "displayName": "Bob"},
        "join",
        user="bob",
    )
    commit = store.commit

    def leave_first(writes, *, check):
        monkeypatch.setattr(store, "commit", commit)
        call("POST", url + "/leave", {"expectedVersion": 3}, "leave", user="bob")
        commit(writes, check=check)

    monkeypatch.setattr(store, "commit", leave_first)
    call(
        "PUT",
        url + "/wishlist",
        {"ideas": "late", "dislikes": "", "city": "", "expectedVersion": 1},
        user="bob",
        status=404,
    )
    assert not call("GET", "/me/exchanges", user="bob")["exchanges"]


def test_full_roster_exclusion_capacity(store, exchange_api):
    import json
    from itertools import combinations

    accounts = {f"guest{i}": str(i) for i in range(19)}
    call = exchange_api(extra_accounts=accounts)
    ex = call(
        "POST",
        "/exchanges",
        {**EX, "name": "🎄" * 80, "challenge": "🎁" * 100},
        "full",
        status=201,
    )
    url = "/exchanges/" + ex["id"]
    link = call("POST", url + "/links", {"expectedVersion": 1}, "invite")
    body = {"token": link["shareUrl"].split("=")[1], "displayName": "🎄" * 40}
    for account in accounts:
        call("POST", "/exchanges/join", body, "join", user=account)
    detail = call("GET", url)
    ids = [m["rosterId"] for m in detail["roster"]]
    pairs = [{"aRosterId": a, "bRosterId": b} for a, b in combinations(ids, 2)]
    result = call(
        "PUT",
        url + "/rules",
        {"expectedVersion": detail["version"], "exclusions": pairs},
    )
    assert len(result["exclusions"]) == 190
    group = store.get(("EX#" + ex["id"], "STATE"))
    assert len(json.dumps(group).encode()) < 400 * 1024 // 2
    # Leave only ten reciprocal pairs available, then measure the drawn state.
    allowed = {frozenset(ids[i : i + 2]) for i in range(0, 20, 2)}
    rules = call(
        "PUT",
        url + "/rules",
        {
            "expectedVersion": result["version"],
            "exclusions": [
                pair for pair in pairs if frozenset(pair.values()) not in allowed
            ],
        },
    )
    call("POST", url + "/draw", {"expectedVersion": rules["version"]}, "draw")
    group = store.get(("EX#" + ex["id"], "STATE"))
    assert len(group["edges"]) == 20
    assert len(json.dumps(group).encode()) < 400 * 1024 // 2


def test_challenge_stays_in_exchange_views(exchange_api):
    call = exchange_api()
    tree = call("POST", "/trees", CREATE, "tree", status=201)
    link = call(
        "POST", "/trees/" + tree["id"] + "/links", {"expectedVersion": 1}, "share"
    )
    visit = {"token": link["shareUrl"].split("=")[1]}
    for index, challenge in enumerate(
        (
            "Handmade",
            "Inside joke",
            "One colour",
            "Under budget",
            "Secret theme & handmade notes",
        )
    ):
        url, token = group(call, str(index), challenge=challenge)
        preview = call("POST", "/exchange-previews", {"token": token}, user="")
        assert preview["challenge"] == call("GET", url)["challenge"] == challenge
        for user in ("", "alice"):
            guest = call("POST", "/visits", visit, user=user)
            assert "challenge" not in guest and challenge not in str(guest)
