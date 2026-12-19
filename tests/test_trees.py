from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from conftest import CREATE, ENV, NOW, api

from services.api.app import configure


def test_single_tree(store):
    call = api(store)
    assert call("GET", "/me/tree")["canCreateTree"]

    def create(i):
        return call("POST", "/trees", CREATE, str(uuid4()), status=201)["id"]

    with ThreadPoolExecutor(4) as pool:
        ids = set(pool.map(create, range(4)))
    assert len(ids) == 1
    assert api(store)("GET", "/me/tree")["tree"]["id"] in ids
    assert call("GET", "/me/tree", user="bob")["tree"] is None


def test_invitation_lifecycle(store):
    call = api(store)
    tree = call("POST", "/trees", CREATE, "create", status=201)
    url = "/trees/" + tree["id"] + "/links"
    params = {"expectedVersion": 1}
    call("POST", url, params, "issue", user="bob", status=404)
    issued = call("POST", url, params, "issue")
    assert issued == call("POST", url, params, "issue")
    assert (
        call("POST", url, {"expectedVersion": 2}, "issue", status=409)["error"]["code"]
        == "KEY_REUSED"
    )
    assert issued["shareUrl"].startswith(ENV["WEB_ORIGIN"] + "/visit#token=")
    guest = {"token": issued["shareUrl"].split("=")[1]}
    view = call("POST", "/visits", guest, user="")
    assert view == call("POST", "/visits", guest)
    assert set(view) == {
        "treeId",
        "displayName",
        "styleId",
        "canContribute",
        "acceptingUntil",
        "revealAt",
        "ornaments",
        "nextCursor",
    }
    rotated = call("POST", url, {"expectedVersion": 2}, "rotate")
    call("POST", "/visits", guest, status=404)
    call("POST", url, params, "issue", status=409)
    guest = {"token": rotated["shareUrl"].split("=")[1]}
    api(store, datetime(2026, 12, 25, tzinfo=UTC))("POST", "/visits", guest, status=404)
    assert call("POST", url + "/revoke", {"expectedVersion": 3}, "revoke") == {
        "shareActive": False,
        "version": 4,
    }
    call("POST", "/visits", guest, status=404)
    call("POST", "/visits", {"token": "wrong"}, status=404)


def test_profile_and_appearance(store):
    call = api(store)
    call("GET", "/me", user="fake", status=401)
    patch = {"expectedVersion": 1, "displayName": "  Test  "}
    assert call("PATCH", "/me", patch)["displayName"] == "Test"
    call("PATCH", "/me", patch, status=409)
    tree = call("POST", "/trees", CREATE, "tree", status=201)
    url = "/trees/" + tree["id"]
    appearance = {
        "version": 1,
        "tree": "trees/cherry-fir",
        "topper": "star",
        "pet": "tabby",
        "petName": "Kit",
        "lights": "original",
        "decor": {},
    }
    edit = {"expectedVersion": 1, "styleId": "spruce", "appearance": appearance}
    call("PATCH", url, edit, user="bob", status=404)
    for invalid in [
        {"tree": "https://example.org"},
        {"version": True},
        {"bad": 1},
        {"decor": {"wrong": "decor/bench"}},
        {"decor": {"leftInner": "invalid"}},
        {"decor": {"leftInner": "decor/bench", "rightInner": "decor/bench"}},
        {"petName": "x" * 21},
    ]:
        call(
            "PATCH", url, {**edit, "appearance": {**appearance, **invalid}}, status=422
        )
    call("PATCH", url, edit)
    call("PATCH", url, edit, status=409)
    assert (
        call("PATCH", url, {"styleId": "spruce", "expectedVersion": 2})["appearance"]
        == appearance
    )
    link = call("POST", url + "/links", {"expectedVersion": 3}, "link")
    view = api(store)(
        "POST", "/visits", {"token": link["shareUrl"].split("=")[1]}, user=""
    )
    assert view["appearance"] == appearance and view["displayName"] == "Test"


def test_gateway_identity(store):
    cfg = {
        "STAGE": "dev",
        "AUTH_ISSUER": "https://issuer.example",
        "CLIENT_ID": "client",
        "WEB_ORIGIN": "https://web.example",
    }
    handle = configure(cfg, store=store, secret=b"x" * 32)
    claims = {
        "sub": "one",
        "iss": cfg["AUTH_ISSUER"],
        "client_id": "client",
        "token_use": "access",
        "scope": "openid",
        "exp": "2100000000",
    }
    for change in [
        None,
        {"token_use": "id"},
        {"iss": "wrong"},
        {"exp": "0"},
        {"scope": ""},
        {"client_id": "other"},
        {},
    ]:
        context = {"http": {"method": "GET", "path": "/v1/me"}}
        if change is not None:
            context["authorizer"] = {"jwt": {"claims": {**claims, **change}}}
        response = handle(
            {"requestContext": context, "headers": {"authorization": "Bearer alice"}}
        )
        assert response["statusCode"] == (200 if change == {} else 401)


def test_link_race(store):
    call = api(store)
    tree = call("POST", "/trees", CREATE, "tree", status=201)
    url = "/trees/" + tree["id"] + "/links"

    def issue(_):
        return call("POST", url, {"expectedVersion": 1}, "same")

    with ThreadPoolExecutor(4) as pool:
        links = list(pool.map(issue, range(4)))
    assert len({link["shareUrl"] for link in links}) == 1
    assert call("GET", "/me/tree")["tree"]["version"] == 2


def test_hosted_rejects_local_adapter(store):
    cfg = {
        "STAGE": "demo",
        "AUTH_ISSUER": "https://issuer.example",
        "CLIENT_ID": "client",
        "WEB_ORIGIN": "https://web.example",
    }
    for overrides in [{"identities": {"local": "owner"}}, {"clock": lambda: NOW}]:
        with pytest.raises(ValueError):
            configure(cfg, store=store, secret=b"x" * 32, **overrides)
