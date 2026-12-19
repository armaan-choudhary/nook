"""Account-only invalidations. The local broker retains a single opaque cursor per user."""

from threading import BoundedSemaphore, Condition, Lock
from uuid import uuid4

from .storage import Record, Writes
from .validation import Problem, require


class Channel:
    def __init__(self) -> None:
        self.changed = Condition()
        self.cursor = uuid4().hex
        self.slots = BoundedSemaphore(4)


class LocalFeed:
    def __init__(self) -> None:
        self.channels: dict[str, Channel] = {}
        self.lock = Lock()
        self.slots = BoundedSemaphore(64)

    def wait(self, uid: str, cursor: str, timeout: float = 20) -> Record:
        require(isinstance(cursor, str) and len(cursor) <= 64)
        with self.lock:
            channel = self.channels.setdefault(uid, Channel())
        if not channel.slots.acquire(False):
            raise Problem(429, "RATE_LIMITED", 10)
        try:
            if not self.slots.acquire(False):
                raise Problem(429, "RATE_LIMITED", 10)
            try:
                with channel.changed:
                    if cursor == channel.cursor:
                        channel.changed.wait_for(
                            lambda: cursor != channel.cursor, timeout
                        )
                    return {"cursor": channel.cursor}
            finally:
                self.slots.release()
        finally:
            channel.slots.release()

    def publish(self, writes: Writes) -> None:
        for uid in recipients(writes):
            with self.lock:
                channel = self.channels.get(uid)
            if channel:
                with channel.changed:
                    channel.cursor = uuid4().hex
                    channel.changed.notify_all()


def recipients(writes: Writes) -> set[str]:
    audience = set()
    for (pk, sk), (_, row) in writes.items():
        if pk.startswith("USER#") and sk.startswith(("MEMBER#", "SEASON#")):
            audience.add(pk[5:])
        if row:
            if pk.startswith("TREE#") and sk == "META":
                audience.add(row["owner"])
            if pk.startswith("EX#") and sk == "STATE":
                audience.update(row["members"])
            audience.update(row.get("notify", []))
    return audience
