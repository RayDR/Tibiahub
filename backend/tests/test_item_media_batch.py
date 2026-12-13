from types import SimpleNamespace
from uuid import uuid4

from sqlalchemy import event

from app.api.v1.items import (
    _canonical_item_descriptor,
    _canonical_item_descriptors,
)
from app.models.media_asset import MediaAsset
from app.services import media_asset_service as media


def test_batch_media_preserves_individual_resolution(db, tmp_path):
    cached_file = tmp_path / "item.gif"
    cached_file.write_bytes(b"GIF89a")

    def item(number, name):
        return SimpleNamespace(
            id=number,
            name=name,
            knowledge_entity_id=uuid4(),
            image_asset_id=None,
        )

    def asset(key, path, status="cached"):
        row = MediaAsset(
            asset_key=key,
            local_path=str(path) if path else None,
            content_type="image/gif",
            size_bytes=6,
            status=status,
        )
        db.add(row)
        db.flush()
        return row

    linked = item(1, "Linked Item")
    canonical = item(2, "Canonical Item")
    legacy = item(3, "Legacy Item")
    missing = item(4, "Missing Item")
    missing_file = item(5, "Missing File Item")
    missing_link = item(6, "Missing Linked Item")

    linked.image_asset_id = asset(
        "test:linked-item",
        cached_file,
    ).id

    asset(
        media.build_canonical_item_asset_key(
            canonical.knowledge_entity_id
        ),
        cached_file,
    )

    asset(
        media.build_legacy_item_asset_key(legacy.name),
        cached_file,
    )

    asset(
        media.build_canonical_item_asset_key(
            missing_file.knowledge_entity_id
        ),
        tmp_path / "nonexistent.gif",
    )

    asset(
        media.build_legacy_item_asset_key(
            missing_file.name
        ),
        cached_file,
    )

    missing_link.image_asset_id = asset(
        "test:missing-linked-item",
        tmp_path / "missing-linked.gif",
    ).id

    asset(
        media.build_legacy_item_asset_key(
            missing_link.name
        ),
        cached_file,
    )

    items = [
        linked,
        canonical,
        legacy,
        missing,
        missing_file,
        missing_link,
    ]

    expected = {
        row.id: _canonical_item_descriptor(db, row)
        for row in items
    }

    queries = []
    connection = db.connection()

    def count(*args):
        queries.append(1)

    event.listen(
        connection, "before_cursor_execute", count
    )

    try:
        actual = _canonical_item_descriptors(db, items)
    finally:
        event.remove(
            connection, "before_cursor_execute", count
        )

    assert actual == expected
    assert len(queries) == 1

    assert actual[linked.id].status == "cached"
    assert actual[canonical.id].status == "cached"
    assert actual[legacy.id].status == "cached"
    assert actual[missing.id].status == "missing"
    assert actual[missing_file.id].status == "cached"

    # Preserve explicit linked-image behavior.
    assert actual[missing_link.id].status == "local_file_missing"


def test_empty_media_batch(db):
    assert _canonical_item_descriptors(db, []) == {}
