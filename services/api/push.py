"""AppSync subscription resolver and retryable DynamoDB Streams publisher."""

import hashlib
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen

from .storage import Record


def subscribe(event: Record, context: object) -> Record | None:
    claims = event["identity"]["claims"]
    exp = claims.get("exp")
    if not isinstance(exp, (int, float)) or isinstance(exp, bool) or exp <= time.time():
        raise ValueError("Not authorized")
    uid = hashlib.sha256(
        (os.environ["AUTH_ISSUER"] + "|" + claims["sub"]).encode()
    ).hexdigest()
    if (
        claims.get("iss") != os.environ["AUTH_ISSUER"]
        or claims.get("client_id") != os.environ["CLIENT_ID"]
        or claims.get("token_use") != "access"
        or "openid" not in claims.get("scope", "").split()
        or event["arguments"].get("account") != uid
    ):
        raise ValueError("Not authorized")
    return None


def batch(records: list[Record], epoch: int) -> dict[str, str]:
    # Group account notifications within the stream batch. No wish, thread or group records.
    result = {}
    for record in records:
        change = record["dynamodb"]
        if record["eventName"] != "INSERT" or change["Keys"]["SK"]["S"] != "OUTBOX":
            continue
        item = json.loads(change["NewImage"]["data"]["S"])
        if item["expiresAtEpoch"] <= epoch:
            continue
        for account in item["targets"]:
            if re.fullmatch("[a-f0-9]{64}", account):
                result[account] = record["eventID"]
    return result


def publish(event: Record, context: object) -> None:
    import boto3  # type: ignore[import-untyped]
    from botocore.auth import SigV4Auth  # type: ignore[import-untyped]
    from botocore.awsrequest import AWSRequest  # type: ignore[import-untyped]

    url = os.environ["GRAPHQL_URL"]
    credentials = boto3.Session().get_credentials().get_frozen_credentials()

    def send(pair: tuple[str, str]) -> None:
        account, nonce = pair
        data = json.dumps(
            {
                "query": "mutation Dispatch($account: ID!, $nonce: ID!) { dispatch(account:$account, nonce:$nonce) { account nonce } }",
                "variables": {"account": account, "nonce": nonce},
            }
        ).encode()
        request = AWSRequest(
            method="POST",
            url=url,
            data=data,
            headers={"Content-Type": "application/json"},
        )
        SigV4Auth(credentials, "appsync", os.environ["AWS_REGION"]).add_auth(request)
        with urlopen(Request(url, data, dict(request.headers)), timeout=3) as response:
            body = json.load(response)
            if body.get("errors") or not body.get("data", {}).get("dispatch"):
                raise RuntimeError("Publish failed")

    try:
        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(send, batch(event["Records"], int(time.time())).items()))
    except Exception:  # noqa: BLE001 — do not log provider details
        raise RuntimeError("Change delivery failed") from None
