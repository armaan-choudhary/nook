"""Independent permutation oracle. Use only fictional IDs and synthetic pairings."""

from itertools import combinations, permutations
from random import Random

import pytest

from services.api.matching import (
    DrawImpossible,
    InvalidDraw,
    Limits,
    Matching,
    Paused,
    draw,
    normalize_exclusions,
    repair,
)


def solutions(roster, exclusions):
    for targets in permutations(roster):
        pairs = dict(zip(roster, targets, strict=True))
        if all(
            g != r and (g, r) not in exclusions and (r, g) not in exclusions
            for g, r in pairs.items()
        ):
            yield pairs


def check_repair(roster, blocked, before, departing, locked):
    remaining = [m for m in roster if m != departing]
    valid = []
    if len(remaining) >= 3:
        valid = [
            pairs
            for pairs in solutions(remaining, blocked)
            if all(pairs.get(g) == before[g] for g in locked)
        ]
    snapshot = before.copy()
    outcome = repair(roster, before, departing, blocked, locked=locked)
    assert before == snapshot
    if not valid:
        assert isinstance(outcome, Paused)
        return
    assert isinstance(outcome, Matching)
    assert outcome.pairs in valid
    assert outcome.changed == {g for g in remaining if outcome.pairs[g] != before[g]}
    assert len(outcome.changed) == min(
        sum(pairs[g] != before[g] for g in remaining) for pairs in valid
    )


def test_documented_repair():
    names = ["Aanya", "Kabir", "Meher", "Dev", "Riya", "Ishaan"]
    before = dict(zip(names, names[1:] + names[:1], strict=True))
    blocked = [("Meher", "Aanya")]
    locks = {"Meher", "Riya", "Ishaan"}
    outcome = repair(names, before, "Kabir", blocked, locked=locks)
    assert isinstance(outcome, Matching)
    assert outcome.changed == {"Aanya", "Dev"}
    assert outcome.pairs == {
        "Aanya": "Riya",
        "Meher": "Dev",
        "Dev": "Meher",
        "Riya": "Ishaan",
        "Ishaan": "Aanya",
    }
    for incident in ("Aanya", "Kabir"):
        assert isinstance(
            repair(names, before, "Kabir", blocked, locked=locks | {incident}), Paused
        )
    direct = repair(names, before, "Kabir", locked=locks)
    assert isinstance(direct, Matching) and direct.changed == {"Aanya"}
    assert all(name not in repr(outcome) for name in names)


def test_exhaustive_small_groups():
    # Every symmetric exclusion graph at sizes 4 and 5. For 4, every valid
    # starting draw, possible departure and subset of locked givers.
    for size in (4, 5):
        roster = tuple("ABCDE"[:size])
        edges = list(combinations(roster, 2))
        for mask in range(1 << len(edges)):
            blocked = {e for i, e in enumerate(edges) if mask & (1 << i)}
            valid = list(solutions(roster, blocked))
            if not valid:
                with pytest.raises(DrawImpossible):
                    draw(roster, blocked, rng=Random(mask))
                continue
            assert draw(roster, blocked, rng=Random(mask)).pairs in valid
            if size == 4:
                for before in valid:
                    for departing in roster:
                        for bits in range(1 << size):
                            locked = {
                                m for i, m in enumerate(roster) if bits & (1 << i)
                            }
                            check_repair(roster, blocked, before, departing, locked)


@pytest.mark.parametrize("seed", range(24))
def test_sampled_repairs(seed):
    rng = Random(seed)
    roster = tuple("ABCDEFG"[: 5 + seed % 3])
    blocked = {pair for pair in combinations(roster, 2) if rng.random() < 0.25}
    valid = list(solutions(roster, blocked))
    if not valid:
        with pytest.raises(DrawImpossible):
            draw(roster, blocked, rng=rng)
        return
    before = rng.choice(valid)
    for departing in roster:
        locked = {g for g in roster if rng.random() < 0.3}
        check_repair(roster, blocked, before, departing, locked)


def test_normalization_and_validation():
    roster = list("ABCD")
    assert normalize_exclusions(roster, [("B", "A"), ("A", "B")]) == {("A", "B")}
    for pair in [("A", "A"), ("X", "C"), ("A", None)]:
        with pytest.raises(InvalidDraw):
            draw(roster, [pair])
    for members in [list("ABC"), list("AABC"), ["A", "B", "C", " "]]:
        with pytest.raises(InvalidDraw):
            draw(members)
    before = dict(zip(roster, "BADC", strict=True))
    for invalid in [{**before, "A": "A"}, {**before, "A": "C"}, {"A": "B"}]:
        with pytest.raises(InvalidDraw):
            repair(roster, invalid, "B")
    with pytest.raises(InvalidDraw):
        repair(roster, before, "B", locked={"X"})
    with pytest.raises(InvalidDraw):
        repair(roster, before, "X")
    with pytest.raises(InvalidDraw):
        repair(roster, before, "B", [("A", "B")])
    assert isinstance(
        repair(roster, before, "B", limits=Limits(min_remaining=4)), Paused
    )
    assert isinstance(repair(list("ABC"), {"A": "B", "B": "C", "C": "A"}, "C"), Paused)


def test_large_reproducible_draw():
    roster = [str(i) for i in range(20)]
    blocked = list(zip(roster[::2], roster[1::2], strict=True))
    result = draw(roster, blocked, rng=Random(42))
    assert result == draw(reversed(roster), blocked, rng=Random(42))
    assert set(result.pairs) == set(result.pairs.values()) == set(roster)
    assert all(
        a != b and (a, b) not in blocked and (b, a) not in blocked
        for a, b in result.pairs.items()
    )
    with pytest.raises(InvalidDraw):
        draw([*roster, "extra"])


def test_augmenting_path_escapes_greedy_dead_end():
    class InOrder(Random):
        def shuffle(self, items):
            pass

    # Greedy A->B, B->A would strand both C and D.
    result = draw(list("ABCD"), [("C", "D")], rng=InOrder())
    assert {result.pairs["C"], result.pairs["D"]} == {"A", "B"}
    # A and B can only give to C. Everyone has at least one neighbor.
    with pytest.raises(DrawImpossible):
        draw(list("ABCD"), [("A", "B"), ("A", "D"), ("B", "D")])


def test_reciprocal_departure_and_lock_roles():
    before = dict(zip("ABCD", "BADC", strict=True))
    # After A leaves, B cannot draw B. D must move to B, while locked
    # giver C can still receive a present from B.
    outcome = repair(before, before, "A", locked={"C"})
    assert isinstance(outcome, Matching)
    assert outcome.pairs == {"B": "C", "C": "D", "D": "B"}
    assert isinstance(repair(before, before, "A", locked={"C", "D"}), Paused)


def test_policy_snapshot_and_invalid_lock():
    with pytest.raises(InvalidDraw):
        Limits(min_remaining=2)
    with pytest.raises(InvalidDraw):
        Limits(max_members=21)
    with pytest.raises(InvalidDraw):
        draw(list("ABCD"), limits=Limits(min_initial=5))
    before = dict(zip("ABCD", "BCDA", strict=True))
    with pytest.raises(InvalidDraw):
        repair(before, before, "C", locked={"missing"})
