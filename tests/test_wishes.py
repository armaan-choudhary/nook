import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import pytest
from conftest import CREATE, api

SEND = "/visits/wishes"
REVEAL = datetime.fromisoformat("2026-12-24T18:30:00Z")


@pytest.fixture
def shared(store):
    call = api(store)
    tid = call("POST", "/trees", CREATE, "create", status=201)["id"]
    path = "/trees/" + tid
    token = call("POST", path + "/links", {"expectedVersion": 1}, "issue")[
        "shareUrl"
    ].split("=")[1]
    return path, {
        "treeToken": token,
        "styleId": "heart",
        "senderMode": "anonymous",
        "text": "Private winter note",
    }


def test_retry_and_seal(store, shared):
    path, data = shared
    call = api(store)

    def send(_):
        return call("POST", SEND, data, "retry", user="", status=201)

    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(send, range(4)))
    assert all(r == results[0] for r in results)
    assert (
        call("POST", SEND, {**data, "text": "changed"}, "retry", status=409)["error"][
            "code"
        ]
        == "KEY_REUSED"
    )
    owner = call("GET", "/me/tree")
    (ornament,) = owner["ornaments"]
    assert ornament["senderLabel"] is None and ornament["isAnonymous"]
    assert owner["tree"]["ornamentCount"] == 1
    assert data["text"] not in json.dumps([owner, results])
    guest = call("POST", "/visits", {"token": data["treeToken"]})
    assert guest["ornaments"] == [results[0]["ornament"]]
    assert set(guest["ornaments"][0]) == {"id", "placementKey", "styleId"}
    wish = path + "/wishes/" + ornament["wishId"]
    for ms in (-1, 0, 1):
        view = api(store, REVEAL + timedelta(milliseconds=ms))
        view("GET", wish, user="bob", status=404)
        view("GET", wish, user="", status=401)
        if ms < 0:
            assert view("GET", wish, status=423)["error"]["code"] == "SEALED"
            view("POST", wish + "/read", {}, "read", status=423)
        else:
            assert view("GET", wish)["text"] == data["text"]
            opened = view("POST", wish + "/read", {}, "read")
            assert opened == view("POST", wish + "/read", {}, "again")
            assert view("GET", wish)["openedAt"] == opened["openedAt"]
            assert view("GET", "/me/tree")["ornaments"][0]["state"] == "opened"


def test_remove_unopened(store, shared, monkeypatch):
    path, data = shared
    call = api(store)
    named = {**data, "senderMode": "named", "senderLabel": " Test "}
    result = call("POST", SEND, named, "one", status=201)
    owner = call("GET", "/me/tree")
    (ornament,) = owner["ornaments"]
    assert ornament["senderLabel"] == "Test"
    route = path + "/ornaments/" + ornament["id"]
    version = owner["tree"]["version"]
    call("DELETE", route, match=version, user="bob", status=404)
    call("DELETE", route, match=version - 1, status=409)
    get = store.get
    reads = []

    def observe(key):
        reads.append(key[1].split("#")[0])
        return get(key)

    monkeypatch.setattr(store, "get", observe)
    call("DELETE", route, match=version, status=204)
    assert "WISH" not in reads
    call("DELETE", route, match=version, status=409)
    call("POST", SEND, named, "one", status=404)
    assert call("POST", "/visits", {"token": data["treeToken"]})["ornaments"] == []
    assert call("GET", "/me/tree")["tree"]["ornamentCount"] == 0
    api(store, REVEAL)("GET", path + "/wishes/" + ornament["wishId"], status=404)
    new = call("POST", SEND, data, "two", status=201)
    assert new["ornament"]["placementKey"] != result["ornament"]["placementKey"]


def test_reject_invalid_and_throttle(store, shared):
    _, data = shared
    call = api(store)
    for change in [
        {"text": " "},
        {"text": "x" * 401},
        {"senderLabel": "fake"},
        {"senderMode": "named"},
        {"userId": "a"},
        {"attachments": ["media"]},
        {"styleId": "bad"},
    ]:
        call("POST", SEND, {**data, **change}, "bad", status=422)
    for i in range(8):
        call("POST", SEND, data, str(i), status=201)
    retry = call("POST", SEND, data, "limit", status=429)
    assert retry["error"]["retryAfterSeconds"] > 0 and retry["error"]["retryable"]
    call("POST", SEND, data, "0", status=201)
    api(store, REVEAL)("POST", SEND, data, "late", status=404)


def test_revocation_between_check_and_write(store, shared, monkeypatch):
    path, data = shared
    call = api(store)
    commit = store.commit

    def revoke_first(writes):
        monkeypatch.setattr(store, "commit", commit)
        call("POST", path + "/links/revoke", {"expectedVersion": 2}, "revoke")
        commit(writes)

    monkeypatch.setattr(store, "commit", revoke_first)
    call("POST", SEND, data, "lost", status=404)
    assert not call("GET", "/me/tree")["ornaments"]


def test_last_slot(store, shared):
    _, data = shared
    for i in range(39):
        api(store, REVEAL - timedelta(minutes=10 - i // 8))(
            "POST", SEND, data, str(i), status=201
        )
    call = api(store, REVEAL - timedelta(seconds=1))

    visit = {"token": data["treeToken"]}
    assert call("POST", "/visits", visit, user="")["canContribute"]

    def send(key):
        return call("POST", SEND, data, key, status=(201, 422))

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(send, ["first", "second"]))
    assert sum("ornament" in r for r in results) == 1
    owner = call("GET", "/me/tree")
    assert (
        len({o["placementKey"] for o in owner["ornaments"]})
        == owner["tree"]["ornamentCount"]
        == 40
    )
    assert not call("POST", "/visits", visit, user="")["canContribute"]
    full = call("POST", SEND, data, "extra", user="", status=422)
    assert full["error"]["code"] == "LIMIT_REACHED"


def test_cutoff_during_submit(store, shared):
    _, data = shared
    ticks = iter([REVEAL - timedelta(milliseconds=1), REVEAL])
    api(store, lambda: next(ticks))("POST", SEND, data, "boundary", status=404)
    assert api(store)("GET", "/me/tree")["tree"]["ornamentCount"] == 0


def test_invite_and_tree_quotas(store, shared):
    path, data = shared
    call = api(store)
    for i in range(16):
        call("POST", SEND, data, str(i), status=201, source=f"192.0.{i}.1")
    call("POST", SEND, data, "over", status=429, source="198.51.100.1")
    link = call("POST", path + "/links", {"expectedVersion": 18}, "rotate")
    data["treeToken"] = link["shareUrl"].split("=")[1]
    for i in range(8):
        call("POST", SEND, data, str(i), status=201, source=f"192.0.{i}.2")
    call("POST", SEND, data, "over", status=429, source="203.0.113.1")
    assert call("GET", "/me/tree")["tree"]["ornamentCount"] == 24


def test_consecutive_anonymous_wishes(store, shared, monkeypatch):
    path, data = shared
    call = api(store)
    receipts = []
    commit = store.commit

    def capture(writes):
        commit(writes)
        receipts.extend(row for (_, sk), (_, row) in writes.items() if sk == "SUBMIT")

    monkeypatch.setattr(store, "commit", capture)
    sent = [call("POST", SEND, data, key, user="", status=201) for key in ("a", "b")]
    assert sent[0] == call("POST", SEND, data, "a", user="", status=201)
    owner = call("GET", "/me/tree")["ornaments"]
    assert len(owner) == 2
    for field in ("id", "wishId", "placementKey"):
        assert len({item[field] for item in owner}) == 2
    guest = call("POST", "/visits", {"token": data["treeToken"]}, user="")
    assert guest["ornaments"] == [item["ornament"] for item in sent]
    assert all(
        set(row) == {"id", "placementKey", "styleId"} for row in guest["ornaments"]
    )
    pk = "TREE#" + path.split("/")[-1]
    for row in store.query(pk, "ORN#"):
        assert set(row) == {
            "id",
            "wishId",
            "placementKey",
            "slot",
            "styleId",
            "createdAt",
            "revision",
        }
    for row in store.query(pk, "WISH#"):
        assert set(row) == {"ornamentId", "text", "revision"}
    # Identical private text must not generate a shared marker across keys.
    assert len({row["fingerprint"] for row in receipts}) == 2


@pytest.mark.parametrize("prefix", ["192.0.2.", "2001:db8:1:2::"])
def test_subnet_quota_and_recovery(store, shared, prefix):
    _, data = shared
    start = REVEAL - timedelta(seconds=80)
    call = api(store, start)
    for n in range(1, 9):
        call("POST", SEND, data, str(n), user="", status=201, source=prefix + str(n))
    retry = call("POST", SEND, data, "9", user="", status=429, source=prefix + "9")
    assert retry["error"]["code"] == "RATE_LIMITED"
    assert retry["error"]["retryAfterSeconds"] == 20
    api(store, start + timedelta(seconds=20))(
        "POST", SEND, data, "9", user="", status=201, source=prefix + "9"
    )


def test_existing_receipt_retries_after_upgrade(store, shared, monkeypatch):
    from services.api.trees import Trees

    _, data = shared
    call = api(store)
    digest = Trees.digest

    def legacy(self, *parts):
        if parts[0] == "wish-body":
            return digest(self, parts[0], parts[-1])
        return digest(self, *parts)

    # Recreate a receipt written by the previous release.
    commit = store.commit

    def old_commit(writes):
        for (_, sk), (_, row) in writes.items():
            if sk == "SUBMIT":
                row["fingerprint"] = row["fingerprint"].removeprefix("v2:")
        commit(writes)

    with monkeypatch.context() as previous:
        previous.setattr(Trees, "digest", legacy)
        previous.setattr(store, "commit", old_commit)
        receipt = api(store)("POST", SEND, data, "old", user="", status=201)
    assert call("POST", SEND, data, "old", user="", status=201) == receipt
    call("POST", SEND, {**data, "text": "changed"}, "old", user="", status=409)
