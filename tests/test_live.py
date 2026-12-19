import hashlib
import json
from concurrent.futures import ThreadPoolExecutor

import pytest
from conftest import CREATE, api

from services.api.live import LocalFeed
from services.api.push import batch, subscribe
from services.api.storage import SQLite
from services.api.validation import Problem


def test_account_feed(store):
    if not isinstance(store, SQLite):
        pytest.skip("Loopback only")
    call = api(store)
    path = "/me/changes"
    call("GET", path, user="", status=401)
    first = call("GET", path)
    other = call("GET", path, user="bob")
    call("POST", "/trees", CREATE, "new", status=201)
    assert set(first) == {"cursor"}
    assert call("GET", path) != first
    assert call("GET", path, user="bob") == other


def test_burst_and_backpressure():
    feed = LocalFeed()
    members = {str(i): {} for i in range(20)}
    before = {uid: feed.wait(uid, "") for uid in [*members, "outside"]}
    writes = {("EX#demo", "STATE"): (1, {"members": members})}
    with ThreadPoolExecutor(max_workers=20) as pool:
        waiting = [
            pool.submit(feed.wait, uid, before[uid]["cursor"], 3) for uid in members
        ]
        for _ in range(5000):
            feed.publish(writes)
        for uid, result in zip(members, waiting, strict=True):
            assert result.result() != before[uid]
    assert len(feed.channels) == 21
    assert feed.wait("outside", "") == before["outside"]
    for semaphore, capacity in [(feed.channels["0"].slots, 4), (feed.slots, 64)]:
        for _ in range(capacity):
            assert semaphore.acquire(False)
        with pytest.raises(Problem) as caught:
            feed.wait("0", "")
        assert caught.value.status == 429 and caught.value.retry == 10
        for _ in range(capacity):
            semaphore.release()
        assert feed.wait("0", "") != before["0"]


def test_stream_batch_and_subscription_scope(monkeypatch):
    accounts = [hashlib.sha256(f"issuer|{i}".encode()).hexdigest() for i in range(20)]
    monkeypatch.setenv("AUTH_ISSUER", "issuer")
    monkeypatch.setenv("CLIENT_ID", "client")
    claims = {
        "iss": "issuer",
        "sub": "0",
        "client_id": "client",
        "scope": "openid",
        "token_use": "access",
    }
    event = {"identity": {"claims": claims}, "arguments": {"account": accounts[0]}}
    assert subscribe(event, None) is None
    event["arguments"]["account"] = accounts[1]
    with pytest.raises(ValueError):
        subscribe(event, None)

    def record(i, expiration=100):
        data = json.dumps({"targets": accounts, "expiresAtEpoch": expiration})
        return {
            "eventName": "INSERT",
            "eventID": str(i),
            "dynamodb": {
                "Keys": {"SK": {"S": "OUTBOX"}},
                "NewImage": {"data": {"S": data}},
            },
        }

    records = [record(i) for i in range(10)]
    assert batch([*records, record(10, 1)], 2) == dict.fromkeys(accounts, "9")
    assert batch(records, 100) == {}
