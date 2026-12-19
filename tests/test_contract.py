import json
import re
import subprocess
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit

import pytest
import yaml
from jsonschema import Draft202012Validator, ValidationError
from openapi_spec_validator import validate

from services.api.app import configure
from services.api.local import server

SPEC = yaml.safe_load(Path("contracts/openapi.yaml").read_text())
ORIGIN = "http://localhost:3000"
handle = configure({"STAGE": "local", "WEB_ORIGIN": ORIGIN})


def check(schema, data):
    Draft202012Validator(
        {"components": SPEC["components"], **schema},
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    ).validate(data)


def test_spec():
    validate(SPEC)


def test_private_field_is_rejected():
    with pytest.raises(ValidationError):
        check(
            SPEC["components"]["schemas"]["GuestOrnament"],
            {"id": "o", "styleId": "heart", "placementKey": "p", "wishId": "secret"},
        )


@pytest.mark.parametrize(
    "path,status",
    [
        ("/health", 200),
        ("/bootstrap", 200),
        ("/visits/uploads", 404),
        ("/private", 404),
    ],
)
def test_gateway(path, status):
    response = handle(
        {
            "requestContext": {"http": {"method": "GET", "path": "/v1" + path}},
            "headers": {"origin": "https://other.example"},
        }
    )
    assert response["statusCode"] == status
    assert "access-control-allow-origin" not in response["headers"]
    assert response["headers"]["cache-control"] == "private, no-store"
    schema = (
        SPEC["paths"][path]["get"]["responses"]["200"]["content"]["application/json"][
            "schema"
        ]
        if status == 200
        else SPEC["components"]["schemas"]["ApiErrorPayload"]
    )
    check(schema, json.loads(response["body"]))


def test_web_client():
    with server(handle) as api:
        worker = Thread(target=api.serve_forever)
        worker.start()
        try:
            wire = json.loads(
                subprocess.check_output(
                    ["node", "tests/client.mjs", f"http://127.0.0.1:{api.server_port}"],
                    timeout=15,
                )
            )
        finally:
            api.shutdown()
            worker.join()
    check(SPEC["components"]["schemas"]["BootstrapResponse"], wire["bootstrap"])
    assert not any(wire["bootstrap"]["capabilities"].values())
    for path, methods in SPEC["paths"].items():
        for method, op in methods.items():
            name = op["operationId"]
            if name in ("health", "getBootstrap"):
                continue
            request = wire["requests"].pop(name)
            url = urlsplit(request["url"])
            assert url.path == "/v1" + re.sub(
                r"{(\w+)}",
                r"\1",
                path.replace("{role}", "giving" if method == "get" else "receiving"),
            ), name
            assert method == request["method"].lower()
            headers = request["headers"]
            assert ("authorization" in headers) == bool(
                op.get("security", SPEC["security"])
            )
            params = op.get("parameters", [])
            assert set(parse_qs(url.query)) == {
                p["name"] for p in params if p["in"] == "query"
            }
            assert {"idempotency-key", "if-match"}.intersection(headers) == {
                p["name"].lower() for p in params if p["in"] == "header"
            }
            if "requestBody" in op:
                check(
                    op["requestBody"]["content"]["application/json"]["schema"],
                    request["body"],
                )
            else:
                assert "body" not in request
    assert not wire["requests"]
