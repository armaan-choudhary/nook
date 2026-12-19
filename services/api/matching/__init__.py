"""Private Secret Santa matching. No transport, persistence or clock dependencies."""

from collections import deque
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from random import Random
from secrets import SystemRandom
from types import MappingProxyType

type Pair = tuple[str, str]
type Neighbors = dict[str, list[str]]


class InvalidDraw(ValueError):
    """The roster, policy, exclusions or prior assignments are inconsistent."""


class DrawImpossible(Exception):
    """No complete initial assignment exists for these restrictions."""


@dataclass(frozen=True)
class Limits:
    min_initial: int = 4
    max_members: int = 20
    min_remaining: int = 3

    def __post_init__(self) -> None:
        if any(
            type(n) is not int
            for n in (self.min_initial, self.min_remaining, self.max_members)
        ) or not (
            3 <= self.min_remaining <= self.min_initial <= self.max_members <= 20
        ):
            raise InvalidDraw("Invalid matching limits")


@dataclass(frozen=True)
class Matching:
    # Never include private edges or affected members in diagnostic representations.
    pairs: Mapping[str, str] = field(repr=False)
    changed: frozenset[str] = field(default_factory=frozenset, repr=False)


@dataclass(frozen=True)
class Paused:
    """No safe repair. The caller must remove access and suspend shopping."""


def _roster(members: Iterable[str]) -> list[str]:
    ids = list(members)
    if not all(isinstance(m, str) and m and m == m.strip() for m in ids) or len(
        set(ids)
    ) != len(ids):
        raise InvalidDraw("Invalid member IDs")
    return sorted(ids)


def normalize_exclusions(
    members: Iterable[str], exclusions: Iterable[Pair]
) -> set[Pair]:
    roster = set(_roster(members))
    result = set()
    for pair in exclusions:
        if not isinstance(pair, tuple) or len(pair) != 2:
            raise InvalidDraw("Expected an exclusion pair")
        a, b = pair
        if (
            not isinstance(a, str)
            or not isinstance(b, str)
            or a not in roster
            or b not in roster
            or a == b
        ):
            raise InvalidDraw("Invalid exclusion")
        result.add((min(a, b), max(a, b)))
    return result


def _neighbors(ids: list[str], exclusions: Iterable[Pair]) -> Neighbors:
    blocked = normalize_exclusions(ids, exclusions)
    return {
        g: [r for r in ids if g != r and (min(g, r), max(g, r)) not in blocked]
        for g in ids
    }


def _validate(graph: Neighbors, pairs: Mapping[str, str]) -> None:
    if (
        pairs.keys() != graph.keys()
        or any(r not in graph[g] for g, r in pairs.items())
        or len(set(pairs.values())) != len(graph)
    ):
        raise InvalidDraw("Expected a complete permitted bijection")


def _augment(
    graph: Neighbors, start: str, inverse: dict[str, str], fixed_targets: frozenset[str]
) -> bool:
    """Flip a shortest alternating path. Only mutate after finding a free target."""
    queue = deque([start])
    # Giver and recipient are distinct roles, even when the same ID fills both.
    previous_target: dict[str, str] = {}
    previous_giver: dict[str, str] = {}
    while queue:
        giver = queue.popleft()
        for target in graph[giver]:
            if target in fixed_targets or target in previous_giver:
                continue
            previous_giver[target] = giver
            occupied = inverse.get(target)
            if occupied is None:
                # Predecessors are independent of the map being updated.
                while True:
                    source = previous_giver[target]
                    inverse[target] = source
                    if source == start:
                        return True
                    target = previous_target[source]
            previous_target[occupied] = target
            queue.append(occupied)
    return False


def draw(
    members: Iterable[str],
    exclusions: Iterable[Pair] = (),
    *,
    limits: Limits = Limits(),
    rng: Random | None = None,
) -> Matching:
    """Randomize traversal once. Valid assignments are not sampled uniformly."""
    ids = _roster(members)
    if not limits.min_initial <= len(ids) <= limits.max_members:
        raise InvalidDraw("Roster outside initial draw limits")
    graph = _neighbors(ids, exclusions)
    random = SystemRandom() if rng is None else rng
    random.shuffle(ids)
    for choices in graph.values():
        random.shuffle(choices)
    inverse: dict[str, str] = {}
    for giver in ids:
        if not _augment(graph, giver, inverse, frozenset()):
            raise DrawImpossible
    pairs = {giver: target for target, giver in inverse.items()}
    _validate(graph, pairs)
    return Matching(MappingProxyType(pairs))


def repair(
    members: Iterable[str],
    before: Mapping[str, str],
    departing: str,
    exclusions: Iterable[Pair] = (),
    *,
    locked: Iterable[str] = (),
    limits: Limits = Limits(),
) -> Matching | Paused:
    """Minimize changed surviving givers for one departure with unchanged rules."""
    ids = _roster(members)
    locks = set(locked)
    if (
        not limits.min_remaining <= len(ids) <= limits.max_members
        or departing not in ids
        or not locks.issubset(ids)
    ):
        raise InvalidDraw("Invalid departure or commitments")
    graph = _neighbors(ids, exclusions)
    _validate(graph, before)
    inverse = {target: giver for giver, target in before.items()}
    start = inverse.pop(departing)
    del inverse[before[departing]]
    del graph[departing]
    if len(graph) < limits.min_remaining or departing in locks or start in locks:
        return Paused()
    for choices in graph.values():
        if departing in choices:
            choices.remove(departing)
    # Each occupied target traversed changes one additional surviving giver.
    # Reserving a locked target also prevents its giver from entering the queue.
    fixed = frozenset(before[giver] for giver in locks)
    if not _augment(graph, start, inverse, fixed):
        return Paused()
    pairs = {giver: target for target, giver in inverse.items()}
    _validate(graph, pairs)
    changed = frozenset(g for g in pairs if pairs[g] != before[g])
    if changed & locks:
        raise InvalidDraw("Locked assignment changed")
    return Matching(MappingProxyType(pairs), changed)
