"""Compare-and-swap transactions shared by the local and hosted stores."""

import json
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from typing import TYPE_CHECKING, Any, Protocol
from uuid import uuid4

if TYPE_CHECKING:
    from .live import LocalFeed

Key = tuple[str, str]
Record = dict[str, Any]
# Each write supplies the version read by the caller. Zero means absent. None deletes an existing row.
Writes = dict[Key, tuple[int, Record | None]]


class Conflict(Exception):
    pass


class Store(Protocol):
    def get(self, key: Key) -> Record | None: ...
    def query(self, pk: str, prefix: str) -> list[Record]: ...
    def snapshot(self, keys: tuple[Key, Key]) -> list[Record | None]: ...
    def commit(
        self, writes: Writes, *, check: tuple[Key, int] | None = None
    ) -> None: ...


class SQLite:
    def __init__(self, path: Path):
        self.feed: LocalFeed | None = None
        self.path = path
        with closing(sqlite3.connect(path)) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS records(pk TEXT,sk TEXT,revision INTEGER,data TEXT,PRIMARY KEY(pk,sk))"
            )

    def expire_media(self, epoch: int) -> None:
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                """DELETE FROM records WHERE pk IN
                (SELECT pk FROM records WHERE pk GLOB 'MEDIA#*' AND sk='META'
                 AND json_extract(data,'$.expiresAtEpoch')<=?)""",
                (epoch,),
            )

    def get(self, key: Key) -> Record | None:
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute(
                "SELECT data FROM records WHERE pk=? AND sk=?", key
            ).fetchone()
            return dict(json.loads(row[0])) if row else None

    def snapshot(self, keys: tuple[Key, Key]) -> list[Record | None]:
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("BEGIN")
            result = []
            for key in keys:
                row = db.execute(
                    "SELECT data FROM records WHERE pk=? AND sk=?", key
                ).fetchone()
                result.append(json.loads(row[0]) if row else None)
            return result

    def query(self, pk: str, prefix: str) -> list[Record]:
        with closing(sqlite3.connect(self.path)) as db:
            rows = db.execute(
                "SELECT data FROM records WHERE pk=? AND sk GLOB ? ORDER BY sk",
                (pk, prefix + "*"),
            )
            return [json.loads(row[0]) for row in rows]

    def commit(self, writes: Writes, *, check: tuple[Key, int] | None = None) -> None:
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if check:
                key, expected = check
                if db.execute(
                    "SELECT revision FROM records WHERE pk=? AND sk=?", key
                ).fetchone() != (expected,):
                    raise Conflict
            for key, (before, data) in writes.items():
                row = db.execute(
                    "SELECT revision FROM records WHERE pk=? AND sk=?", key
                ).fetchone()
                if (row[0] if row else 0) != before:
                    raise Conflict
                if data is None:
                    db.execute("DELETE FROM records WHERE pk=? AND sk=?", key)
                    continue
                db.execute(
                    "INSERT OR REPLACE INTO records VALUES(?,?,?,?)",
                    (*key, before + 1, json.dumps({**data, "revision": before + 1})),
                )
        if self.feed:
            self.feed.publish(writes)


class Dynamo:
    def __init__(self, client: Any, table: str, live: bool = False):
        self.live = live
        self.client = client
        self.table = table

    @staticmethod
    def keys(key: Key) -> Record:
        return {"PK": {"S": key[0]}, "SK": {"S": key[1]}}

    def get(self, key: Key) -> Record | None:
        item = self.client.get_item(
            TableName=self.table, Key=self.keys(key), ConsistentRead=True
        ).get("Item")
        if not item:
            return None
        return {**json.loads(item["data"]["S"]), "revision": int(item["revision"]["N"])}

    def snapshot(self, keys: tuple[Key, Key]) -> list[Record | None]:
        try:
            rows = self.client.transact_get_items(
                TransactItems=[
                    {"Get": {"TableName": self.table, "Key": self.keys(key)}}
                    for key in keys
                ]
            )["Responses"]
        except self.client.exceptions.TransactionCanceledException as exc:
            if any(
                reason.get("Code") == "TransactionConflict"
                for reason in exc.response.get("CancellationReasons", [])
            ):
                raise Conflict from exc
            raise
        return [
            {
                **json.loads(row["Item"]["data"]["S"]),
                "revision": int(row["Item"]["revision"]["N"]),
            }
            if row.get("Item")
            else None
            for row in rows
        ]

    def query(self, pk: str, prefix: str) -> list[Record]:
        pages = self.client.get_paginator("query").paginate(
            TableName=self.table,
            ConsistentRead=True,
            KeyConditionExpression="PK = :tree AND begins_with(SK, :prefix)",
            ExpressionAttributeValues={":tree": {"S": pk}, ":prefix": {"S": prefix}},
        )
        return [
            {
                **json.loads(item["data"]["S"]),
                "revision": int(item["revision"]["N"]),
            }
            for page in pages
            for item in page["Items"]
        ]

    def commit(self, writes: Writes, *, check: tuple[Key, int] | None = None) -> None:
        if self.live:
            from .live import recipients

            targets = recipients(writes)
            if targets:
                writes = {
                    **writes,
                    ("HINT#" + uuid4().hex, "OUTBOX"): (
                        0,
                        {
                            "targets": sorted(targets),
                            "expiresAtEpoch": int(time.time()) + 300,
                        },
                    ),
                }
        actions: list[Record] = []
        if check:
            key, expected = check
            actions.append(
                {
                    "ConditionCheck": {
                        "TableName": self.table,
                        "Key": self.keys(key),
                        "ConditionExpression": "revision = :old",
                        "ExpressionAttributeValues": {":old": {"N": str(expected)}},
                    }
                }
            )
        for key, (before, data) in writes.items():
            if data is None:
                actions.append(
                    {
                        "Delete": {
                            "TableName": self.table,
                            "Key": self.keys(key),
                            "ConditionExpression": "revision = :old",
                            "ExpressionAttributeValues": {":old": {"N": str(before)}},
                        }
                    }
                )
                continue
            item = {
                **self.keys(key),
                "revision": {"N": str(before + 1)},
                "data": {"S": json.dumps(data)},
            }
            if "expiresAtEpoch" in data:
                item["expiresAtEpoch"] = {"N": str(data["expiresAtEpoch"])}
            put: Record = {
                "TableName": self.table,
                "Item": item,
                "ConditionExpression": "attribute_not_exists(PK)",
            }
            if before:
                put.update(
                    ConditionExpression="revision = :old",
                    ExpressionAttributeValues={":old": {"N": str(before)}},
                )
            actions.append({"Put": put})
        try:
            self.client.transact_write_items(TransactItems=actions)
        except self.client.exceptions.TransactionCanceledException as exc:
            if any(
                reason.get("Code") in ("ConditionalCheckFailed", "TransactionConflict")
                for reason in exc.response.get("CancellationReasons", [])
            ):
                raise Conflict from exc
            raise
