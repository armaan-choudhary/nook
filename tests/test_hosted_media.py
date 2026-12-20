"""Tests for hosted S3 wish media and Phase 1.1 strictness/normalization fixes."""

import io
import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from PIL import Image

from services.api.app import configure
from services.api.media_handler import process_staged_object
from services.api.trees import Trees
from services.api.wishes import Wishes

NOW = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)
REVEAL = datetime(2026, 12, 26, 0, 0, tzinfo=UTC)
HOSTED_ENV = {
    "STAGE": "demo",
    "WEB_ORIGIN": "https://web.example.invalid",
    "AUTH_ISSUER": "https://issuer.example.invalid",
    "CLIENT_ID": "client",
    "STAGE_BUCKET": "nook-stage-test",
    "CLEAN_BUCKET": "nook-clean-test",
}


class FakeS3:
    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], tuple[bytes, str]] = {}

    def generate_presigned_url(
        self, operation: str, *, Params: dict[str, object], ExpiresIn: int
    ) -> str:
        bucket = Params["Bucket"]
        key = Params["Key"]
        return f"https://{bucket}.s3.us-east-1.amazonaws.com/{key}?op={operation}&exp={ExpiresIn}"

    def put_object(
        self,
        *,
        Bucket: str,
        Key: str,
        Body: bytes,
        ContentType: str = "",
        **_: object,
    ) -> None:
        self.objects[(Bucket, Key)] = (Body, ContentType)

    def head_object(self, *, Bucket: str, Key: str) -> dict[str, object]:
        body, ctype = self.objects[(Bucket, Key)]
        return {"ContentLength": len(body), "ContentType": ctype}

    def get_object(self, *, Bucket: str, Key: str) -> dict[str, object]:
        body, _ = self.objects[(Bucket, Key)]
        return {"Body": io.BytesIO(body)}

    def delete_object(self, *, Bucket: str, Key: str) -> None:
        self.objects.pop((Bucket, Key), None)


def _png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (24, 24), "green").save(buf, format="PNG")
    return buf.getvalue()


def _hosted_call(
    store: object,
    s3: FakeS3 | None,
    *,
    env: dict[str, str] | None = None,
    now: datetime = NOW,
):
    from services.api.storage import Store

    assert isinstance(store, object)
    # Bypass configure's hosted clock guard by exercising Trees directly for time-travel tests
    # and configure() for bootstrap/header checks.
    cfg_env = env if env is not None else HOSTED_ENV
    handle = configure(cfg_env, store=store, secret=b"x" * 32, s3=s3)  # type: ignore[arg-type]

    def call(
        method: str,
        path: str,
        body: dict[str, object] | None = None,
        *,
        key: str = "",
        user: str = "alice",
        content_type: str = "application/json",
        if_match: str = "",
    ) -> dict[str, object]:
        claims: dict[str, object] = {}
        if user:
            claims = {
                "sub": user,
                "iss": cfg_env["AUTH_ISSUER"],
                "client_id": cfg_env["CLIENT_ID"],
                "token_use": "access",
                "scope": "openid",
                "exp": str(int(now.timestamp()) + 3600),
            }
        headers: dict[str, str] = {}
        if body is not None:
            headers["content-type"] = content_type
        if key:
            headers["idempotency-key"] = key
        if if_match:
            headers["if-match"] = if_match
        event: dict[str, object] = {
            "requestContext": {
                "http": {
                    "method": method,
                    "path": "/v1" + path,
                    "sourceIp": "127.0.0.1",
                },
                "authorizer": {"jwt": {"claims": claims}} if claims else {},
            },
            "headers": headers,
        }
        if body is not None:
            event["body"] = json.dumps(body)
        return handle(event)

    _ = Store
    return call


def test_content_type_normalization_and_utc_z(store):
    from conftest import CREATE, ENV, api
    from conftest import NOW as BASE_NOW

    from services.api.storage import SQLite

    if not isinstance(store, SQLite):
        pytest.skip("SQLite only")
    handle = configure(
        ENV,
        store=store,
        secret=b"x" * 32,
        identities={"alice": "a"},
        clock=lambda: BASE_NOW,
    )
    res = handle(
        {
            "requestContext": {
                "http": {"method": "POST", "path": "/v1/trees", "sourceIp": "127.0.0.1"}
            },
            "headers": {
                "authorization": "Bearer alice",
                "content-type": " Application/JSON ; charset=utf-8 ",
                "idempotency-key": "norm-1",
            },
            "body": json.dumps(CREATE),
        }
    )
    assert res["statusCode"] == 201
    tree = json.loads(res["body"])
    call = api(store)
    token = call("POST", f"/trees/{tree['id']}/links", {"expectedVersion": 1}, "lnk")[
        "shareUrl"
    ].split("=")[1]
    raw = _png_bytes()
    grant = call(
        "POST",
        "/visits/uploads",
        {
            "treeToken": token,
            "kind": "image",
            "mediaType": "image/png",
            "sizeBytes": len(raw),
        },
        "u1",
        user="",
    )
    assert grant["expiresAt"].endswith("Z")
    put_res = handle(
        {
            "requestContext": {"http": {"method": "PUT", "path": grant["uploadUrl"]}},
            "headers": {
                "content-type": " IMAGE/PNG ; charset=binary ",
                "idempotency-key": grant["requiredHeaders"]["Idempotency-Key"],
            },
            "body": raw,
        }
    )
    assert put_res["statusCode"] == 204


def test_hosted_media_bootstrap_flags_and_fail_closed(store):
    # Partial bucket config fails closed.
    with pytest.raises(ValueError, match="STAGE_BUCKET"):
        configure(
            {
                "STAGE": "demo",
                "WEB_ORIGIN": "https://web.example.invalid",
                "AUTH_ISSUER": "https://issuer.example.invalid",
                "CLIENT_ID": "client",
                "STAGE_BUCKET": "only-one",
            },
            store=store,
            secret=b"x" * 32,
            s3=FakeS3(),
        )
    # Without buckets, media capability flags remain false.
    base_env = {
        k: v for k, v in HOSTED_ENV.items() if k not in ("STAGE_BUCKET", "CLEAN_BUCKET")
    }
    res_off = _hosted_call(store, None, env=base_env)("GET", "/bootstrap")
    caps_off = json.loads(str(res_off["body"]))["capabilities"]
    assert not caps_off["photoWishes"]
    assert not caps_off["voiceNoteWishes"]
    assert not caps_off["doodleWishes"]

    # With both buckets and S3 client, media capability flags turn on.
    res_on = _hosted_call(store, FakeS3())("GET", "/bootstrap")
    caps_on = json.loads(str(res_on["body"]))["capabilities"]
    assert caps_on["photoWishes"]
    assert caps_on["voiceNoteWishes"]
    assert caps_on["doodleWishes"]


def test_hosted_s3_media_lifecycle(store):
    from services.api.app import POLICY
    from services.api.media import Media

    policy = json.loads(POLICY.read_text())
    s3 = FakeS3()
    trees = Trees(store, b"x" * 32, policy, HOSTED_ENV["WEB_ORIGIN"])
    media = Media(
        store,
        trees.digest,
        s3=s3,
        stage_bucket=HOSTED_ENV["STAGE_BUCKET"],
        clean_bucket=HOSTED_ENV["CLEAN_BUCKET"],
    )
    trees.wishes.media = media
    now_clock = lambda: NOW
    reveal_clock = lambda: REVEAL

    # Create tree & invite link as alice.
    tree = trees.dispatch(
        "POST",
        "/v1/trees",
        "alice",
        {
            "seasonId": policy["season"]["id"],
            "styleId": policy["supportedTreeStyles"][0],
        },
        {},
        "tree-1",
        now_clock,
        "127.0.0.1",
        "",
    )
    link = trees.dispatch(
        "POST",
        f"/v1/trees/{tree['id']}/links",
        "alice",
        {"expectedVersion": tree["version"]},
        {},
        "link-1",
        now_clock,
        "127.0.0.1",
        "",
    )
    token = link["shareUrl"].split("=")[1]
    raw = _png_bytes()

    # Grant returns presigned S3 PUT URL and UTC Z timestamp.
    grant = trees.dispatch(
        "POST",
        "/v1/visits/uploads",
        None,
        {
            "treeToken": token,
            "kind": "image",
            "mediaType": "image/png",
            "sizeBytes": len(raw),
        },
        {},
        "up-1",
        now_clock,
        "127.0.0.1",
        "",
    )
    mid = grant["mediaId"]
    assert grant["uploadUrl"].startswith(
        f"https://{HOSTED_ENV['STAGE_BUCKET']}.s3.us-east-1.amazonaws.com/staging/{mid}"
    )
    assert grant["expiresAt"].endswith("Z")
    assert grant["requiredHeaders"] == {"Content-Type": "image/png"}

    # Status before cleaner runs is pending.
    st = trees.dispatch(
        "POST",
        "/v1/visits/uploads/status",
        None,
        {"treeToken": token, "mediaId": mid},
        {},
        "",
        now_clock,
        "127.0.0.1",
        "",
    )
    assert st["state"] == "pending"

    # Simulate client upload to staging bucket and run S3 cleaner.
    s3.put_object(
        Bucket=HOSTED_ENV["STAGE_BUCKET"],
        Key=f"staging/{mid}",
        Body=raw,
        ContentType="image/png",
    )
    outcome = process_staged_object(
        store,
        s3,
        HOSTED_ENV["STAGE_BUCKET"],
        HOSTED_ENV["CLEAN_BUCKET"],
        f"staging/{mid}",
        clock=now_clock,
    )
    assert outcome == "approved"
    assert (HOSTED_ENV["STAGE_BUCKET"], f"staging/{mid}") not in s3.objects
    clean_bytes, clean_type = s3.objects[(HOSTED_ENV["CLEAN_BUCKET"], f"clean/{mid}")]
    assert clean_bytes[8:12] == b"WEBP" and clean_type == "image/webp"

    # Complete returns approved status.
    comp = trees.dispatch(
        "POST",
        "/v1/visits/uploads/complete",
        None,
        {"treeToken": token, "mediaId": mid},
        {},
        "cmp-1",
        now_clock,
        "127.0.0.1",
        "",
    )
    assert comp == {"mediaId": mid, "state": "approved"}

    # Submit wish with approved attachment.
    sent = trees.dispatch(
        "POST",
        "/v1/visits/wishes",
        None,
        {
            "treeToken": token,
            "styleId": policy["supportedOrnamentIds"][0],
            "text": "Warm winter wishes",
            "senderMode": "anonymous",
            "attachments": [mid],
        },
        {},
        "wish-1",
        now_clock,
        "127.0.0.1",
        "",
    )
    owner = trees.dispatch(
        "GET",
        "/v1/me/tree",
        "alice",
        {},
        {"seasonId": policy["season"]["id"]},
        "",
        now_clock,
        "127.0.0.1",
        "",
    )
    orn = owner["ornaments"][0]
    assert orn["id"] == sent["ornament"]["id"]
    attach_path = f"/v1/trees/{tree['id']}/wishes/{orn['wishId']}/attachments/{mid}"

    # Sealed before reveal.
    from services.api.validation import Problem

    with pytest.raises(Problem) as sealed:
        trees.dispatch(
            "GET", attach_path, "alice", {}, {}, "", now_clock, "127.0.0.1", ""
        )
    assert sealed.value.status == 423

    # After reveal, owner gets presigned S3 GET URL; /content helper is disabled.
    read = trees.dispatch(
        "GET", attach_path, "alice", {}, {}, "", reveal_clock, "127.0.0.1", ""
    )
    assert read["readUrl"].startswith(
        f"https://{HOSTED_ENV['CLEAN_BUCKET']}.s3.us-east-1.amazonaws.com/clean/{mid}"
    )
    assert read["expiresAt"].endswith("Z")
    with pytest.raises(Problem):
        trees.dispatch(
            "GET",
            attach_path + "/content",
            "alice",
            {},
            {"until": str(int(REVEAL.timestamp()) + 60), "sig": "x"},
            "",
            reveal_clock,
            "127.0.0.1",
            "",
        )

    # Deleting ornament removes DB meta and best-effort deletes clean S3 object.
    trees.dispatch(
        "DELETE",
        f"/v1/trees/{tree['id']}/ornaments/{orn['id']}",
        "alice",
        {},
        {},
        "",
        reveal_clock,
        "127.0.0.1",
        str(owner["tree"]["version"]),
    )
    assert store.get(("MEDIA#" + mid, "META")) is None
    assert (HOSTED_ENV["CLEAN_BUCKET"], f"clean/{mid}") not in s3.objects
    _ = Wishes, SimpleNamespace


def test_s3_cleaner_rejects_bad_and_skips_stale(store):
    from services.api.app import POLICY
    from services.api.media import Media

    policy = json.loads(POLICY.read_text())
    s3 = FakeS3()
    trees = Trees(store, b"x" * 32, policy, HOSTED_ENV["WEB_ORIGIN"])
    media = Media(
        store,
        trees.digest,
        s3=s3,
        stage_bucket=HOSTED_ENV["STAGE_BUCKET"],
        clean_bucket=HOSTED_ENV["CLEAN_BUCKET"],
    )
    trees.wishes.media = media
    now_clock = lambda: NOW

    tree = trees.dispatch(
        "POST",
        "/v1/trees",
        "alice",
        {
            "seasonId": policy["season"]["id"],
            "styleId": policy["supportedTreeStyles"][0],
        },
        {},
        "t1",
        now_clock,
        "127.0.0.1",
        "",
    )
    link = trees.dispatch(
        "POST",
        f"/v1/trees/{tree['id']}/links",
        "alice",
        {"expectedVersion": tree["version"]},
        {},
        "l1",
        now_clock,
        "127.0.0.1",
        "",
    )
    token = link["shareUrl"].split("=")[1]
    raw = _png_bytes()

    # 1. Size mismatch -> rejected, staging deleted.
    g1 = trees.dispatch(
        "POST",
        "/v1/visits/uploads",
        None,
        {
            "treeToken": token,
            "kind": "image",
            "mediaType": "image/png",
            "sizeBytes": len(raw),
        },
        {},
        "g1",
        now_clock,
        "127.0.0.1",
        "",
    )
    s3.put_object(
        Bucket=HOSTED_ENV["STAGE_BUCKET"],
        Key=f"staging/{g1['mediaId']}",
        Body=b"short",
        ContentType="image/png",
    )
    assert (
        process_staged_object(
            store,
            s3,
            HOSTED_ENV["STAGE_BUCKET"],
            HOSTED_ENV["CLEAN_BUCKET"],
            f"staging/{g1['mediaId']}",
            clock=now_clock,
        )
        == "rejected"
    )
    assert store.get(("MEDIA#" + g1["mediaId"], "META"))["state"] == "rejected"
    assert (HOSTED_ENV["STAGE_BUCKET"], f"staging/{g1['mediaId']}") not in s3.objects

    # 2. Invalid image bytes -> rejected, staging deleted.
    g2 = trees.dispatch(
        "POST",
        "/v1/visits/uploads",
        None,
        {"treeToken": token, "kind": "image", "mediaType": "image/png", "sizeBytes": 5},
        {},
        "g2",
        now_clock,
        "127.0.0.1",
        "",
    )
    s3.put_object(
        Bucket=HOSTED_ENV["STAGE_BUCKET"],
        Key=f"staging/{g2['mediaId']}",
        Body=b"xxxxx",
        ContentType="image/png",
    )
    assert (
        process_staged_object(
            store,
            s3,
            HOSTED_ENV["STAGE_BUCKET"],
            HOSTED_ENV["CLEAN_BUCKET"],
            f"staging/{g2['mediaId']}",
            clock=now_clock,
        )
        == "rejected"
    )
    assert store.get(("MEDIA#" + g2["mediaId"], "META"))["state"] == "rejected"

    # 3. Stale/revoked tree -> skipped, clean & staging deleted.
    g3 = trees.dispatch(
        "POST",
        "/v1/visits/uploads",
        None,
        {
            "treeToken": token,
            "kind": "image",
            "mediaType": "image/png",
            "sizeBytes": len(raw),
        },
        {},
        "g3",
        now_clock,
        "127.0.0.1",
        "",
    )
    trees.dispatch(
        "POST",
        f"/v1/trees/{tree['id']}/links/revoke",
        "alice",
        {"expectedVersion": link["version"]},
        {},
        "rev-1",
        now_clock,
        "127.0.0.1",
        "",
    )
    s3.put_object(
        Bucket=HOSTED_ENV["STAGE_BUCKET"],
        Key=f"staging/{g3['mediaId']}",
        Body=raw,
        ContentType="image/png",
    )
    assert (
        process_staged_object(
            store,
            s3,
            HOSTED_ENV["STAGE_BUCKET"],
            HOSTED_ENV["CLEAN_BUCKET"],
            f"staging/{g3['mediaId']}",
            clock=now_clock,
        )
        == "skipped"
    )
    assert (HOSTED_ENV["STAGE_BUCKET"], f"staging/{g3['mediaId']}") not in s3.objects
    assert (HOSTED_ENV["CLEAN_BUCKET"], f"clean/{g3['mediaId']}") not in s3.objects
    _ = timedelta
