import json
import os
from contextlib import ExitStack
from datetime import UTC, datetime
from http.client import HTTPConnection
from threading import Thread
from urllib.parse import urlencode
from uuid import uuid4

import pytest

from services.api.app import configure
from services.api.local import server
from services.api.storage import Dynamo, SQLite

ENV = {"STAGE": "local", "WEB_ORIGIN": "http://localhost:3000"}
CREATE = {"seasonId": "winter-2026", "styleId": "spruce"}
NOW = datetime(2026, 12, 19, tzinfo=UTC)


@pytest.fixture(
    params=["sqlite"] + (["dynamo"] if os.getenv("NOOK_TEST_DYNAMO") == "1" else [])
)
def store(request, tmp_path):
    if request.param == "sqlite":
        yield SQLite(tmp_path / "db")
        return
    import boto3

    client = boto3.client(
        "dynamodb",
        endpoint_url="http://127.0.0.1:18000",
        region_name="us-east-1",
        aws_access_key_id="local",
        aws_secret_access_key="local",
    )
    table = "nook" + uuid4().hex
    client.create_table(
        TableName=table,
        BillingMode="PAY_PER_REQUEST",
        AttributeDefinitions=[
            {"AttributeName": k, "AttributeType": "S"} for k in ["PK", "SK"]
        ],
        KeySchema=[
            {"AttributeName": "PK", "KeyType": "HASH"},
            {"AttributeName": "SK", "KeyType": "RANGE"},
        ],
    )
    try:
        yield Dynamo(client, table)
    finally:
        client.delete_table(TableName=table)


def api(store, instant=NOW, *, extra_accounts=None, servers=None):
    handle = configure(
        ENV,
        store=store,
        secret=b"x" * 32,
        identities={"alice": "a", "bob": "b", "cara": "c", **(extra_accounts or {})},
        clock=instant if callable(instant) else lambda: instant,
    )

    if servers is not None:
        listener = servers.enter_context(server(handle))
        worker = Thread(target=listener.serve_forever, args=(0.02,))
        worker.start()
        servers.callback(worker.join)
        servers.callback(listener.shutdown)

    def call(
        method,
        path,
        data=None,
        key=None,
        user="alice",
        status=200,
        match=None,
        source="192.0.2.1",
    ):
        headers = {
            **({"authorization": "Bearer " + user} if user else {}),
            "content-type": "application/json",
        }
        if match is not None:
            headers["if-match"] = str(match)
        if key:
            headers["idempotency-key"] = key
        query = (
            {"seasonId": "winter-2026"}
            if method == "GET" and path in ("/me/tree", "/me/exchanges")
            else {}
        )
        body = json.dumps(data) if data is not None else None
        if servers is None:
            r = handle(
                {
                    "requestContext": {
                        "http": {
                            "method": method,
                            "path": "/v1" + path,
                            "sourceIp": source,
                        }
                    },
                    "headers": headers,
                    "queryStringParameters": query,
                    "body": body,
                }
            )
        else:
            connection = HTTPConnection(*listener.server_address, timeout=10)
            try:
                target = "/v1" + path + ("?" + urlencode(query) if query else "")
                connection.request(method, target, body, headers)
                response = connection.getresponse()
                r = {
                    "statusCode": response.status,
                    "headers": response.headers,
                    "body": response.read(),
                }
            finally:
                connection.close()
        assert r["statusCode"] in (
            status if isinstance(status, tuple) else (status,)
        ), r["statusCode"]
        if r["statusCode"] == 429:
            error = json.loads(r["body"])["error"]
            assert error["code"] == "RATE_LIMITED" and error["retryable"]
            assert int(r["headers"]["retry-after"]) == error["retryAfterSeconds"] > 0
        if status == 204:
            assert not r["body"]
            return None
        return json.loads(r["body"])

    return call


@pytest.fixture
def exchange_api(store):
    """Exercise Gateway events on SQLite and real loopback HTTP on DynamoDB Local."""
    with ExitStack() as stack:

        def create(instant=NOW, **kwargs):
            return api(
                store,
                instant,
                servers=stack if isinstance(store, Dynamo) else None,
                **kwargs,
            )

        yield create
