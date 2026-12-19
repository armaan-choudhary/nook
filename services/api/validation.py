import unicodedata
from typing import Any

from .storage import Record


class Problem(Exception):
    def __init__(
        self,
        status: int = 404,
        code: str = "RESOURCE_UNAVAILABLE",
        retry: int | None = None,
    ):
        self.retry = retry
        self.status = status
        self.code = code


def require(ok: object) -> None:
    if not ok:
        raise Problem(422, "INVALID_INPUT")


def fields(data: Record, required: str, optional: str = "") -> None:
    require(
        set(required.split()) <= data.keys() <= set((required + " " + optional).split())
    )


def label(value: Any, limit: int, empty: bool = False) -> str:
    require(isinstance(value, str) and len(value) <= limit and (empty or value.strip()))
    require(
        all(
            c not in "<>" and unicodedata.category(c) not in ("Cc", "Cf", "Cs")
            for c in value
        )
    )
    return str(value).strip()


def version(body: Record, current: Record) -> None:
    require(type(body["expectedVersion"]) is int)
    if body["expectedVersion"] != current["revision"]:
        raise Problem(409, "VERSION_CONFLICT")
