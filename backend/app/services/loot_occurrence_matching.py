from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable
from typing import TypeVar


ExistingT = TypeVar("ExistingT")
IncomingT = TypeVar("IncomingT")


def match_loot_occurrences(
    *,
    existing_rows: Iterable[ExistingT],
    incoming_rows: Iterable[IncomingT],
    existing_key: Callable[[ExistingT], str],
    incoming_key: Callable[[IncomingT], str],
    exact_match: Callable[[ExistingT, IncomingT], bool],
) -> list[tuple[IncomingT, ExistingT | None]]:
    """
    Match repeated loot occurrences one-to-one.

    Multiple drops with the same normalized item name are legitimate source
    records. Reserve exact existing matches first, then pair any remaining
    incoming occurrences with remaining rows of the same normalized item.
    Create a new row only when no existing occurrence remains available.

    Existing rows are never consumed more than once.
    """

    existing_by_key: dict[str, list[ExistingT]] = defaultdict(list)

    for row in existing_rows:
        key = existing_key(row)

        if key:
            existing_by_key[key].append(row)

    incoming = list(incoming_rows)
    incoming_by_key: dict[str, list[tuple[int, IncomingT]]] = defaultdict(list)

    for index, item in enumerate(incoming):
        key = incoming_key(item)

        if key:
            incoming_by_key[key].append((index, item))

    assignments: list[ExistingT | None] = [None for _item in incoming]

    for key, indexed_items in incoming_by_key.items():
        candidates = list(existing_by_key.get(key, []))
        consumed: set[int] = set()
        matched_incoming: set[int] = set()

        # Reserve exact matches first so a changed occurrence cannot take
        # the existing row that already represents a later input occurrence.
        for incoming_index, item in indexed_items:
            for candidate_index, row in enumerate(candidates):
                if candidate_index in consumed:
                    continue
                if not exact_match(row, item):
                    continue

                assignments[incoming_index] = row
                consumed.add(candidate_index)
                matched_incoming.add(incoming_index)
                break

        remaining_candidates = [
            row
            for candidate_index, row in enumerate(candidates)
            if candidate_index not in consumed
        ]
        remaining_incoming = [
            (incoming_index, item)
            for incoming_index, item in indexed_items
            if incoming_index not in matched_incoming
        ]

        for (incoming_index, _item), row in zip(
            remaining_incoming,
            remaining_candidates,
        ):
            assignments[incoming_index] = row

    return list(zip(incoming, assignments))
