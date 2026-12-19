import os

import boto3  # type: ignore[import-untyped]

from api.app import Json, configure
from api.storage import Dynamo

# Lambda logs unhandled errors. Keep failure metrics without provider messages,
# request data, or exception chains reaching the runtime logger.
try:
    secret = boto3.client("secretsmanager").get_secret_value(
        SecretId=os.environ["LINK_KEY_REF"]
    )["SecretString"]
    handle = configure(
        os.environ,
        store=Dynamo(
            boto3.client("dynamodb"),
            os.environ["TABLE_NAME"],
            live=os.environ.get("LIVE_SYNC") == "true",
        ),
        secret=secret.encode(),
    )
except Exception:  # noqa: BLE001 — Lambda log redaction boundary
    raise RuntimeError("Nook API initialization failed") from None


def handler(event: Json, context: object) -> Json:
    try:
        return handle(event)
    except Exception:  # noqa: BLE001 — Lambda log redaction boundary
        raise RuntimeError("Nook API invocation failed") from None
