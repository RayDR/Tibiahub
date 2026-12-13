from uuid import uuid4

from app.api.v1 import items
from app.knowledge.services import (
    KnowledgeGraphService,
    RelationshipInput,
)
from app.models.creature import Creature
from app.models.loot import Loot

from tests.test_knowledge_graph import (
    entity,
    graph_registry,
)
from tests.test_canonical_item_media_binding import _item


def test_batch_graph_preserves_direction_and_provenance(
    db, graph_registry,
):
    creature = entity(db, "creature", "Batch Demon")
    item = entity(db, "item", "Batch Horn")
    empty = entity(db, "item", "Batch Empty")

    for provider in ("tibiawiki", "tibiadata"):
        KnowledgeGraphService.upsert(
            db,
            RelationshipInput(
                source_entity_id=creature.uuid,
                target_entity_id=item.uuid,
                relationship_type="drops",
                source_provider_id=provider,
                confidence="medium",
            ),
        )

    KnowledgeGraphService.upsert(
        db,
        RelationshipInput(
            source_entity_id=creature.uuid,
            target_entity_id=item.uuid,
            relationship_type="drops",
            confidence="verified",
            manual_override=True,
        ),
    )

    KnowledgeGraphService.upsert(
        db,
        RelationshipInput(
            source_entity_id=item.uuid,
            relationship_type="dropped_by",
            target_entity_type="creature",
            unresolved_name="Unresolved Batch Creature",
            resolution_state="unresolved",
            source_provider_id="tibiawiki",
        ),
    )

    db.flush()

    ids = [
        creature.uuid,
        item.uuid,
        empty.uuid,
        uuid4(),
    ]

    for relationship_type in (
        None,
        "drops",
        "dropped_by",
    ):
        expected = {
            key: KnowledgeGraphService.depth_one(
                db,
                key,
                relationship_type=relationship_type,
            )
            for key in ids
        }

        actual = KnowledgeGraphService.depth_one_many(
            db,
            ids + [item.uuid],
            relationship_type=relationship_type,
        )

        assert actual == expected

    result = KnowledgeGraphService.depth_one_many(
        db,
        [item.uuid],
        relationship_type="dropped_by",
    )

    outgoing, incoming = result[item.uuid]

    assert len(outgoing) == 1
    assert outgoing[0].resolution_state == "unresolved"

    assert len(incoming) == 1
    assert incoming[0].provenance_count == 3
    assert incoming[0].manual_verified is True


def test_empty_batch_graph(db):
    assert KnowledgeGraphService.depth_one_many(
        db, []
    ) == {}


def test_batch_loot_preserves_values_and_duplicate_fallback(
    db, graph_registry, monkeypatch,
):
    first = _item(db, "Batch First Loot")
    second = _item(db, "Batch Second Loot")
    empty = _item(db, "Batch Empty Loot")

    creature_entity = entity(
        db, "creature", "Batch Loot Creature"
    )

    creature_entity.status = "active"
    creature_entity.visibility = "public"

    creature = Creature(
        name=creature_entity.canonical_name,
        normalized_name="batch loot creature",
        slug=creature_entity.slug,
        knowledge_entity_id=creature_entity.uuid,
        is_hidden=False,
    )

    db.add(creature)
    db.flush()

    for item in (first, second):
        KnowledgeGraphService.upsert(
            db,
            RelationshipInput(
                source_entity_id=creature_entity.uuid,
                target_entity_id=item.knowledge_entity_id,
                relationship_type="drops",
                source_provider_id="tibiawiki",
            ),
        )

    def add_loot(item, chance):
        db.add(
            Loot(
                creature_id=creature.id,
                item_name=item.name,
                normalized_name=item.normalized_name,
                percentage=chance,
                rarity="Rare",
                min_amount=1,
                max_amount=3,
            )
        )

    add_loot(first, 2.5)

    # Ambiguous legacy duplicate pair.
    add_loot(second, 5.0)
    add_loot(second, 5.0)

    db.flush()

    rows = [first, second, empty]

    expected = {
        row.id: items._canonical_item_drops(db, row)
        for row in rows
    }

    assert len(expected[first.id]) == 1
    assert expected[first.id][0].chance == 2.5
    assert expected[second.id][0].chance == 5.0
    assert expected[empty.id] == []

    relationships = KnowledgeGraphService.depth_one_many(
        db,
        [row.knowledge_entity_id for row in rows],
        relationship_type="dropped_by",
    )

    original = items._canonical_item_drops
    fallback_calls = []

    def tracked(db, item, **kwargs):
        fallback_calls.append(item.id)
        return original(db, item, **kwargs)

    monkeypatch.setattr(
        items,
        "_canonical_item_drops",
        tracked,
    )

    actual = items._canonical_item_drops_many(
        db, rows, relationships,
    )

    assert actual == expected
    assert fallback_calls == [second.id]
