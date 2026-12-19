import base64
import io
import json
from datetime import timedelta
from urllib.parse import parse_qsl, urlsplit

import pytest
from conftest import CREATE, ENV, NOW, api
from PIL import Image, PngImagePlugin
from test_wishes import REVEAL, SEND
from test_wishes import shared as shared  # noqa: PLC0414

from services.api.app import configure
from services.api.storage import SQLite


def png():
    data = io.BytesIO()
    info = PngImagePlugin.PngInfo()
    info.add_text("Author", "Sensitive identity")
    Image.new("RGB", (20, 20), "red").save(data, format="PNG", pnginfo=info)
    return data.getvalue()


def upload(store, data, raw, key="file", kind="image", mime="image/png", duration=None):
    call = api(store)
    body = {
        "treeToken": data["treeToken"],
        "kind": kind,
        "mediaType": mime,
        "sizeBytes": len(raw),
    }
    if duration:
        body["durationMs"] = duration
    grant = call("POST", "/visits/uploads", body, key, user="")
    assert grant == call("POST", "/visits/uploads", body, key, user="")
    handle = configure(ENV, store=store, secret=b"x" * 32, clock=lambda: NOW)
    event = {
        "requestContext": {"http": {"method": "PUT", "path": grant["uploadUrl"]}},
        "headers": {k.lower(): v for k, v in grant["requiredHeaders"].items()},
        "body": raw,
    }
    for _ in range(2):
        assert handle(event)["statusCode"] == 204
    assert handle({**event, "body": bytes(len(raw))})["statusCode"] == 409
    ref = {"treeToken": data["treeToken"], "mediaId": grant["mediaId"]}
    result = call("POST", "/visits/uploads/complete", ref, key, user="")
    assert result == call("POST", "/visits/uploads/complete", ref, key, user="")
    assert result == call("POST", "/visits/uploads/status", ref, user="")
    return result


def test_media_lifecycle(store, shared):
    if not isinstance(store, SQLite):
        pytest.skip("Private SQLite storage only")
    path, data = shared
    item = upload(store, data, png())
    assert item["state"] == "approved"
    call = api(store)
    payload = {**data, "attachments": [item["mediaId"]]}
    initial = call("POST", SEND, payload, "once", user="", status=201)
    assert initial == call("POST", SEND, payload, "once", user="", status=201)
    call("POST", SEND, payload, "again", user="", status=422)
    owner = call("GET", "/me/tree")
    ornament = owner["ornaments"][0]
    assert ornament["attachmentKinds"] == ["image"]
    guest = call("POST", "/visits", {"token": data["treeToken"]}, user="")
    assert "attachment" not in json.dumps(guest)
    assert item["mediaId"] not in json.dumps([guest, owner, initial])
    wish = path + "/wishes/" + ornament["wishId"]
    read = wish + "/attachments/" + item["mediaId"]
    call("GET", read, status=423)
    later = api(store, REVEAL)
    later("GET", read, user="bob", status=404)
    later("GET", read, user="", status=401)
    assert later("GET", wish)["attachments"][0]["id"] == item["mediaId"]
    url = later("GET", read)["readUrl"]
    assert url.startswith("/v1/")

    def fetch(user="alice", now=REVEAL):
        handle = configure(
            ENV,
            store=store,
            secret=b"x" * 32,
            identities={"alice": "a", "bob": "b"},
            clock=lambda: now,
        )
        return handle(
            {
                "requestContext": {
                    "http": {"method": "GET", "path": urlsplit(url).path}
                },
                "headers": {"authorization": "Bearer " + user},
                "queryStringParameters": dict(parse_qsl(urlsplit(url).query)),
            }
        )

    assert base64.b64decode(fetch()["body"])[8:12] == b"WEBP"
    assert fetch("bob")["statusCode"] == 404
    assert fetch(now=REVEAL + timedelta(seconds=60))["statusCode"] == 404
    later(
        "DELETE",
        path + "/ornaments/" + ornament["id"],
        match=owner["tree"]["version"],
        status=204,
    )
    later("GET", read, status=404)
    assert fetch()["statusCode"] == 404
    assert store.get(("MEDIA#" + item["mediaId"], "CLEAN")) is None


def recording(seconds):
    import av

    buf = io.BytesIO()
    with av.open(buf, "w", format="webm") as out:
        stream = out.add_stream("libopus", rate=48000)
        stream.cctx.layout = "mono"
        frame = av.AudioFrame(format="s16", layout="mono", samples=4800)
        frame.sample_rate = 48000
        frame.planes[0].update(bytes(frame.planes[0].buffer_size))
        for _ in range(seconds * 10):
            for packet in stream.encode(frame):
                out.mux(packet)
        for packet in stream.encode(None):
            out.mux(packet)
    return buf.getvalue()


def test_decoders():
    from services.api.media import clean

    for raw, mime in [
        (png(), "image/jpeg"),
        (b"<svg/>", "image/png"),
        (b"junk", "audio/webm"),
        (recording(61), "audio/webm"),
    ]:
        assert clean(raw, mime) == (b"", {})
    content, attrs = clean(png(), "image/png")
    assert b"Sensitive identity" not in content and attrs["mediaType"] == "image/webp"
    content, attrs = clean(recording(1), "audio/webm")
    assert attrs["durationMs"] == 1000 and content.startswith(b"RIFF")


def test_media_scope_and_expiry(store, shared):
    if not isinstance(store, SQLite):
        pytest.skip("Private SQLite storage only")
    _, data = shared
    call = api(store)
    mid = upload(store, data, png())["mediaId"]
    tid = call("POST", "/trees", CREATE, "other", user="bob", status=201)["id"]
    token = call(
        "POST", f"/trees/{tid}/links", {"expectedVersion": 1}, "issue", user="bob"
    )["shareUrl"].split("=")[1]
    call(
        "POST",
        SEND,
        {**data, "treeToken": token, "attachments": [mid]},
        "wrong",
        user="",
        status=422,
    )
    call(
        "POST",
        SEND,
        {**data, "attachments": [mid, mid]},
        "duplicate",
        user="",
        status=422,
    )
    assert upload(store, data, b"invalid", "bad")["state"] == "rejected"
    store.expire_media(int(NOW.timestamp()) + 601)
    assert store.get(("MEDIA#" + mid, "CLEAN")) is None
    assert store.get(("MEDIA#" + mid, "META")) is None


def test_remove_unopened_media(store, shared):
    if not isinstance(store, SQLite):
        pytest.skip("Private SQLite storage only")
    path, data = shared
    call = api(store)
    ids = [
        upload(store, data, png())["mediaId"],
        upload(store, data, png(), "drawing", "doodle")["mediaId"],
        upload(store, data, recording(1), "voice", "voiceNote", "audio/webm", 1000)[
            "mediaId"
        ],
    ]
    payload = {**data, "attachments": ids}
    sent = call("POST", SEND, payload, "retry", user="", status=201)
    assert sent == call("POST", SEND, payload, "retry", user="", status=201)
    owner = call("GET", "/me/tree")
    (ornament,) = owner["ornaments"]
    assert ornament["attachmentKinds"] == ["image", "doodle", "voiceNote"]
    call(
        "DELETE",
        path + "/ornaments/" + ornament["id"],
        match=owner["tree"]["version"],
        status=204,
    )
    for mid in ids:
        for sk in ("CLEAN", "META"):
            assert store.get(("MEDIA#" + mid, sk)) is None


def test_media_put_retries_tree_conflict_without_recleaning(store, shared, monkeypatch):
    if not isinstance(store, SQLite):
        pytest.skip("Private SQLite storage only")
    from services.api import media as media_mod
    from services.api.storage import Conflict

    _, data = shared
    raw = png()
    call = api(store)
    grant = call(
        "POST",
        "/visits/uploads",
        {
            "treeToken": data["treeToken"],
            "kind": "image",
            "mediaType": "image/png",
            "sizeBytes": len(raw),
        },
        "conflict-key",
        user="",
    )
    clean_calls = 0
    real_clean = media_mod.clean

    def counted_clean(buf, mime):
        nonlocal clean_calls
        clean_calls += 1
        return real_clean(buf, mime)

    monkeypatch.setattr(media_mod, "clean", counted_clean)
    commit_calls = 0
    real_commit = store.commit

    def flaky_commit(writes, *, check=None):
        nonlocal commit_calls
        commit_calls += 1
        if commit_calls == 1:
            raise Conflict
        return real_commit(writes, check=check)

    monkeypatch.setattr(store, "commit", flaky_commit)
    handle = configure(ENV, store=store, secret=b"x" * 32, clock=lambda: NOW)
    res = handle(
        {
            "requestContext": {"http": {"method": "PUT", "path": grant["uploadUrl"]}},
            "headers": {k.lower(): v for k, v in grant["requiredHeaders"].items()},
            "body": raw,
        }
    )
    assert res["statusCode"] == 204
    assert clean_calls == 1
    assert commit_calls == 2
