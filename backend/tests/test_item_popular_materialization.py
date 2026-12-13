from types import SimpleNamespace
from unittest.mock import Mock

from app.api.v1 import items


def test_popular_materializes_only_requested_items(monkeypatch):
    limit = 12

    rows = [
        SimpleNamespace(id=i)
        for i in range(1, 25)
    ]

    db = Mock()
    db.query.return_value.filter.return_value.all.return_value = rows

    monkeypatch.setattr(
        items.EntityMetadataService,
        "get_popular",
        lambda *args, **kwargs: [
            SimpleNamespace(entity_id=row.id)
            for row in rows
        ],
    )

    builder = Mock(side_effect=lambda db, item: item.id)

    monkeypatch.setattr(
        items,
        "_build_canonical_item_results",
        lambda db, rows: [builder(db, row) for row in rows],
    )

    result = items.get_popular_items(limit=limit, db=db)

    assert result == list(range(1, limit + 1))
    assert builder.call_count == limit


def test_popular_preserves_fallback(monkeypatch):
    first = SimpleNamespace(id=1)
    fallback = [
        SimpleNamespace(id=2),
        SimpleNamespace(id=3),
    ]

    db = Mock()

    canonical_query = Mock()
    canonical_query.filter.return_value.all.return_value = [first]

    fallback_query = Mock()
    fallback_query.filter.return_value.order_by.return_value.limit.return_value.all.return_value = fallback

    db.query.side_effect = [canonical_query, fallback_query]

    monkeypatch.setattr(
        items.EntityMetadataService,
        "get_popular",
        lambda *args, **kwargs: [
            SimpleNamespace(entity_id=1),
            SimpleNamespace(entity_id=99),
        ],
    )

    builder = Mock(side_effect=lambda db, item: item.id)

    monkeypatch.setattr(
        items,
        "_build_canonical_item_results",
        lambda db, rows: [builder(db, row) for row in rows],
    )

    result = items.get_popular_items(limit=3, db=db)

    assert result == [1, 2, 3]
    assert builder.call_count == 3


def test_item_handlers_are_sync():
    import inspect

    expected = {
        "get_item_highlights",
        "get_popular_items",
        "get_trending_items",
        "search_items",
        "get_item_detail",
    }

    endpoints = {
        route.endpoint.__name__: route.endpoint
        for route in items.router.routes
        if route.endpoint.__name__ in expected
    }

    assert set(endpoints) == expected

    for endpoint in endpoints.values():
        assert not inspect.iscoroutinefunction(endpoint)
