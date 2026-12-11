"""Publication gates for legacy Location projections."""

from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from sqlalchemy.orm import Session, joinedload

from app.knowledge.dto.npc_location import location_publication_ready
from app.knowledge.models import KnowledgeEntity
from app.knowledge.services.graph import ConsolidatedRelationship
from app.models.external_data import TibiaWikiLocation


def location_row_publication_ready(row: TibiaWikiLocation) -> bool:
    metadata = row.provider_metadata if isinstance(row.provider_metadata, dict) else {}
    return location_publication_ready(
        description=row.description,
        location_kind=row.location_kind,
        region=row.region,
        parent_location=row.parent_location,
        minimum_level=row.minimum_level,
        maximum_level=row.maximum_level,
        access_notes=row.access_notes,
        npcs=row.npcs or [],
        creatures=row.creatures or [],
        quests=row.quests or [],
        sublocations=row.sublocations or [],
        nearby_locations=metadata.get("nearby_location_names") or [],
    )


def public_location_query(db: Session):
    return (
        db.query(TibiaWikiLocation)
        .join(KnowledgeEntity, KnowledgeEntity.uuid == TibiaWikiLocation.knowledge_entity_id)
        .options(joinedload(TibiaWikiLocation.knowledge_entity))
        .filter(
            KnowledgeEntity.status == "active",
            KnowledgeEntity.visibility == "public",
            TibiaWikiLocation.provider_metadata["publication_state"].as_string() == "published",
        )
    )


def location_publication_states(db: Session, entity_ids: set[UUID]) -> dict[UUID, str | None]:
    if not entity_ids:
        return {}
    rows = db.query(
        TibiaWikiLocation.knowledge_entity_id,
        TibiaWikiLocation.provider_metadata["publication_state"].as_string(),
    ).filter(TibiaWikiLocation.knowledge_entity_id.in_(entity_ids)).all()
    return {row[0]: row[1] for row in rows}


def is_public_place_entity(db: Session, entity_uuid: UUID | None) -> bool:
    if entity_uuid is None:
        return False
    states = location_publication_states(db, {entity_uuid})
    return entity_uuid not in states or states[entity_uuid] == "published"


def public_relationships(
    db: Session,
    relationships: Iterable[ConsolidatedRelationship],
) -> list[ConsolidatedRelationship]:
    visible: list[ConsolidatedRelationship] = []
    values = list(relationships)
    place_ids = {
        relationship.target_entity_id
        for relationship in values
        if relationship.target_entity_id is not None
        and relationship.target_type in {"location", "area", "town"}
    }
    place_states = location_publication_states(db, place_ids)
    for relationship in values:
        target_id = relationship.target_entity_id
        if target_id is None:
            visible.append(relationship)
            continue
        if relationship.target_status != "active" or relationship.target_visibility != "public":
            continue
        if (
            relationship.target_type in {"location", "area", "town"}
            and target_id in place_states
            and place_states[target_id] != "published"
        ):
            continue
        visible.append(relationship)
    return visible
