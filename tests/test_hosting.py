"""Offline invariants for the SAM trust boundaries and public release."""

import json
from pathlib import Path

import yaml

TEMPLATE = Path("infra/template.yaml")


def test_private_origins():
    resources = yaml.load(TEMPLATE.read_text(), Loader=yaml.BaseLoader)["Resources"]
    for name in ("Web", "Art"):
        props = resources[name + "Bucket"]["Properties"]
        assert list(props["PublicAccessBlockConfiguration"].values()) == ["true"] * 4
        assert props["VersioningConfiguration"]["Status"] == "Enabled"
        allow = resources[name + "Policy"]["Properties"]["PolicyDocument"]["Statement"][
            0
        ]
        assert allow["Action"] == "s3:GetObject"
        assert allow["Principal"] == {"Service": "cloudfront.amazonaws.com"}
        assert allow["Condition"]["StringEquals"]["AWS:SourceArn"].endswith(
            "distribution/${Delivery}"
        )
    assert (
        resources["OriginAccess"]["Properties"]["OriginAccessControlConfig"][
            "SigningBehavior"
        ]
        == "always"
    )


def test_hosted_policy(store):
    from services.api.app import configure

    env = {
        "STAGE": "demo",
        "WEB_ORIGIN": "https://web.example.invalid",
        "AUTH_ISSUER": "https://issuer.example.invalid",
        "CLIENT_ID": "client",
    }
    event = {"requestContext": {"http": {"method": "GET", "path": "/v1/bootstrap"}}}
    result = configure(env, store=store, secret=b"x" * 32)(event)
    body = json.loads(result["body"])
    assert body["manifestUrl"] == (
        f"{env['WEB_ORIGIN']}/art/releases/demo/{body['artRevision']}/manifest.json"
    )
    assert result["headers"]["cache-control"] == "private, no-store"
    assert "access-control-allow-origin" not in result["headers"]
    assert not any(body["capabilities"].values())


def test_edge_routes_and_cache():
    import subprocess

    resources = yaml.load(TEMPLATE.read_text(), Loader=yaml.BaseLoader)["Resources"]
    config = resources["Delivery"]["Properties"]["DistributionConfig"]
    assert all(
        o["OriginAccessControlId"] == "OriginAccess.Id" for o in config["Origins"]
    )
    assert config["Origins"][0]["OriginPath"] == "/web/${Stage}/${WebRelease}"
    assert config["CacheBehaviors"][0]["PathPattern"] == "/art/releases/*"
    for behavior in [config["DefaultCacheBehavior"], *config["CacheBehaviors"]]:
        assert behavior["AllowedMethods"] == ["GET", "HEAD"]
        assert behavior["ViewerProtocolPolicy"] in {"redirect-to-https", "https-only"}
        policy = resources[behavior["CachePolicyId"]]["Properties"]["CachePolicyConfig"]
        keys = policy["ParametersInCacheKeyAndForwardedToOrigin"]
        assert keys["CookiesConfig"]["CookieBehavior"] == "none"
        assert keys["HeadersConfig"]["HeaderBehavior"] == "none"
        if behavior["TargetOriginId"] == "Web":
            assert keys["QueryStringsConfig"]["QueryStringBehavior"] == "none"
            assert policy["MaxTTL"] == "0"
        else:
            assert keys["QueryStringsConfig"]["QueryStrings"] == ["revision", "sha256"]
    code = resources["WebRoutes"]["Properties"]["FunctionCode"]
    routes = {
        "/": "/index.html",
        "/auth": "/auth.html",
        "/visit": "/visit.html",
        "/exchange/join": "/exchange/join.html",
        "/exchanges/" + "1" * 32: "/exchanges/shell.html",
        "/exchanges/" + "a" * 32 + ".txt": "/exchanges/shell.txt",
        "/auth.txt": "/auth.txt",
        "/v1/me": "/v1/me",
        "/exchanges/unknown": "/exchanges/unknown",
    }
    actual = subprocess.check_output(
        [
            "node",
            "-e",
            code
            + """
const routes = JSON.parse(process.argv[1]);
console.log(JSON.stringify(routes.map(uri =>
  handler({request: {uri, querystring: {code: {value: "test"}}}}))));
""",
            json.dumps(list(routes)),
        ],
        text=True,
    )
    assert json.loads(actual) == [
        {"uri": path, "querystring": {}} for path in routes.values()
    ]


def test_identity_and_operational_boundaries():
    r = yaml.load(TEMPLATE.read_text(), Loader=yaml.BaseLoader)["Resources"]
    api = r["Api"]["Properties"]
    http = r["Http"]["Properties"]
    client = r["Browser"]["Properties"]
    origin = "https://${Delivery.DomainName}"
    assert api["Environment"]["Variables"]["WEB_ORIGIN"] == origin
    assert http["CorsConfiguration"]["AllowOrigins"] == [origin]
    assert set(client["CallbackURLs"]) == {
        origin + p for p in ["/", "/auth", "/exchange/join"]
    }
    assert client["GenerateSecret"] == "false" and client["AllowedOAuthFlows"] == [
        "code"
    ]
    events = [event["Properties"] for event in api["Events"].values()]
    assert len(events) == 32
    assert {e["Path"] for e in events if "Auth" not in e} == {
        "/v1/health",
        "/v1/bootstrap",
        "/v1/visits",
        "/v1/visits/wishes",
        "/v1/exchange-previews",
    }
    assert all(
        e["Auth"] == {"Authorizer": "Cognito", "AuthorizationScopes": ["openid"]}
        for e in events
        if "Auth" in e
    )
    assert int(http["DefaultRouteSettings"]["ThrottlingRateLimit"]) > 0
    assert "AccessLogSettings" not in http
    assert "Logging" not in r["Delivery"]["Properties"]["DistributionConfig"]
    assert api["LoggingConfig"]["LogGroup"] == "ApiLogs"
    assert r["ApiLogs"]["Properties"]["RetentionInDays"] == "LogDays"
    assert api["Role"] == "ApiRole.Arn"
    statements = r["ApiRole"]["Properties"]["Policies"][0]["PolicyDocument"][
        "Statement"
    ]
    assert {item["Resource"] for item in statements} == {
        "State.Arn",
        "LinkKey",
        "ApiLogs.Arn",
    }
    assert r["Budget"]["Properties"]["Budget"]["BudgetLimit"]["Amount"] == "MonthlyUSD"


def test_package_rejects_unsafe_settings_and_changed_art(tmp_path):
    import hashlib

    import pytest

    from scripts.hosting import package, settings

    env = {
        "NOOK_STAGE": "dev",
        "NOOK_RELEASE": "abc123",
        "NOOK_WEB_ORIGIN": "https://web.example.invalid",
        "NOOK_API_ORIGIN": "https://api.example.invalid",
        "NOOK_OAUTH_ORIGIN": "https://login.example.invalid",
        "NOOK_CLIENT_ID": "test",
    }
    for key, bad in [
        ("NOOK_STAGE", "local"),
        ("NOOK_RELEASE", "../other"),
        ("NOOK_API_ORIGIN", "http://localhost:8000"),
        ("NOOK_OAUTH_ORIGIN", "https://test.example/auth"),
    ]:
        with pytest.raises(ValueError):
            settings(env | {key: bad})
    stage, release, config = settings(env)
    export = tmp_path / "out"
    png = export / "art/nook/runtime/tree/test.png"
    png.parent.mkdir(parents=True)
    png.write_bytes(b"changed")
    revision = json.loads(Path("services/api/policy.json").read_text())["artRevision"]
    manifest = {
        "revision": revision,
        "basePath": "/art/nook/runtime",
        "assets": [
            {"file": "tree/test.png", "sha256": hashlib.sha256(b"original").hexdigest()}
        ],
    }
    (export / "art/manifest.json").write_text(json.dumps(manifest))
    with pytest.raises(ValueError, match="digest"):
        package(export, tmp_path / "release", stage, release, config)


def test_lambda_redacts_unhandled_errors(monkeypatch):
    import os
    import runpy
    import sys
    import traceback
    from types import SimpleNamespace

    import pytest

    monkeypatch.syspath_prepend(str(Path("services").resolve()))
    # Only the hosted environment belongs in the Lambda import, never Make dev flags.
    monkeypatch.setattr(os, "environ", {})
    for name, value in {
        "STAGE": "demo",
        "WEB_ORIGIN": "https://web.example.invalid",
        "AUTH_ISSUER": "https://issuer.example.invalid",
        "CLIENT_ID": "test",
        "LINK_KEY_REF": "local",
        "TABLE_NAME": "test",
    }.items():
        monkeypatch.setenv(name, value)

    def fail(*args, **kwargs):
        raise ValueError("private-sentinel")

    sdk = SimpleNamespace(client=fail)
    monkeypatch.setitem(sys.modules, "boto3", sdk)
    with pytest.raises(RuntimeError) as init:
        runpy.run_path("services/api/entry.py")
    assert "private-sentinel" not in "".join(traceback.format_exception(init.value))

    sdk.client = lambda service: SimpleNamespace(
        get_secret_value=lambda **kwargs: {"SecretString": "x" * 32}
    )
    handler = runpy.run_path("services/api/entry.py")["handler"]
    monkeypatch.setitem(handler.__globals__, "handle", fail)
    with pytest.raises(RuntimeError) as request:
        handler({}, None)
    assert "private-sentinel" not in "".join(traceback.format_exception(request.value))
