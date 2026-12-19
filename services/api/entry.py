import os

import boto3  # type: ignore[import-untyped]

from api.app import Json, configure
from api.storage import Dynamo

secret = boto3.client("secretsmanager").get_secret_value(
    SecretId=os.environ["LINK_KEY_REF"]
)["SecretString"]
handle = configure(
    os.environ,
    store=Dynamo(boto3.client("dynamodb"), os.environ["TABLE_NAME"]),
    secret=secret.encode(),
)


def handler(event: Json, context: object) -> Json:
    return handle(event)
