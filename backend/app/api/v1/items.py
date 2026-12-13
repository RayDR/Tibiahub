"""Items/Loot API endpoints."""
from difflib import SequenceMatcher
from datetime import UTC, datetime, timedelta
from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi import HTTPException, Request, Response
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.db.database import SessionLocal, get_db
from app.models.creature import Creature
from app.models import Loot as LootModel
from app.models.external_data import (
    Item as ExternalItemModel,
    TibiaWikiLocation,
    TibiaWikiNpc,
    TibiaWikiQuest,
)
from app.models.spawn_location import SpawnLocation
from app.models.entity_metadata import EntityMetadata
from app.models.media_asset import MediaAsset
from app.schemas import ItemDetail, ItemDropCreature, ItemMedia, ItemRelatedEntity, ItemSearchResult
from app.api.v1.local_media import (
    LocalMediaDescriptor,
    _bridge_legacy_item_descriptor,
    build_local_media_file_response,
    resolve_local_media_descriptor,
)
from app.services.entity_metadata_service import EntityMetadataService
from app.services import media_asset_service as media_svc
from app.services.text_utils import normalize_search_text
from app.knowledge.services import KnowledgeGraphService
from app.knowledge.services.location_publication import public_location_query, public_relationships

router = APIRouter(prefix="/items", tags=["items"])

_ITEM_COMPLETENESS_FIELDS = {
    "description", "item_type", "category", "weight", "value", "level_requirement",
    "tradeable", "stackable", "buy_from", "sell_to", "rewards_from", "required_for",
}


def _item_provenance(item: ExternalItemModel) -> dict:
    raw = item.raw_data if isinstance(item.raw_data, dict) else {}
    supplied = set(raw.get("supplied_fields") or [])
    if not supplied:
        field_map = {
            "description": item.description, "item_type": item.type, "category": item.category,
            "weight": item.weight, "value": item.value, "level_requirement": item.level_required,
            "tradeable": item.tradeable, "stackable": item.stackable, "buy_from": item.buy_from,
            "sell_to": item.sell_to, "rewards_from": item.rewards_from, "required_for": item.required_for,
        }
        supplied = {key for key, value in field_map.items() if value not in (None, "", [], {})}
    return {
        "canonical_id": item.knowledge_entity_id,
        "external_id": item.external_id,
        "source_provider": item.source_name,
        "supplied_fields": sorted(supplied),
        "missing_fields": sorted(_ITEM_COMPLETENESS_FIELDS - supplied),
        "tradeable": item.tradeable,
        "stackable": item.stackable,
    }


def _placeholder_svg(label: str) -> bytes:
    safe = media_svc.escape_svg_text(label or "Unknown Item", limit=42)
    return (
        "<svg xmlns='http://www.w3.org/2000/svg' width='320' height='320' viewBox='0 0 320 320'>"
        "<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>"
        "<stop offset='0%' stop-color='#111827'/><stop offset='100%' stop-color='#1f2937'/></linearGradient></defs>"
        "<rect width='320' height='320' fill='url(#g)'/>"
        "<rect x='108' y='86' width='104' height='104' rx='12' fill='#374151'/><rect x='84' y='208' width='152' height='16' rx='8' fill='#4b5563'/>"
        f"<text x='160' y='278' text-anchor='middle' fill='#d1d5db' font-size='14' font-family='Arial, sans-serif'>{safe}</text>"
        "</svg>"
    ).encode("utf-8")


def _descriptor_for_asset(
    asset: MediaAsset | None,
    *,
    fallback_key: str,
    label: str,
) -> LocalMediaDescriptor:
    if asset is None:
        return LocalMediaDescriptor(None, None, None, None, fallback_key, "missing", label)
    if asset.status == "cached" and not asset.file_exists():
        return LocalMediaDescriptor(None, None, None, asset.sha256_hash, asset.asset_key, "local_file_missing", label)
    return LocalMediaDescriptor(
        local_path=str(asset.local_path) if asset.local_path else None,
        content_type=asset.content_type,
        size_bytes=asset.size_bytes,
        asset_hash=asset.sha256_hash,
        asset_key=asset.asset_key,
        status=asset.status,
        fallback_label=label,
    )


def _canonical_item_descriptor(
    db: Session,
    item: ExternalItemModel,
    *,
    assets_by_id=None,
    assets_by_key=None,
) -> LocalMediaDescriptor:
    canonical_key = media_svc.build_canonical_item_asset_key(item.knowledge_entity_id)
    if item.image_asset_id is not None:
        return _descriptor_for_asset(
            (
                assets_by_id.get(item.image_asset_id)
                if assets_by_id is not None
                else db.get(MediaAsset, item.image_asset_id)
            ),
            fallback_key=canonical_key,
            label=item.name,
        )

    descriptor = _descriptor_for_asset(
        (
            assets_by_key.get(canonical_key)
            if assets_by_key is not None
            else media_svc.get_asset(db, canonical_key)
        ),
        fallback_key=canonical_key,
        label=item.name,
    )
    return _bridge_legacy_item_descriptor(
        db, descriptor,
        assets_by_key=assets_by_key,
    )


def _canonical_item_descriptors(
    db: Session,
    items: list[ExternalItemModel],
) -> dict[int, LocalMediaDescriptor]:
    """Resolve item media using one bounded batch query."""
    asset_ids = {
        item.image_asset_id
        for item in items
        if item.image_asset_id is not None
    }

    asset_keys = set()

    for item in items:
        if item.image_asset_id is not None:
            continue

        asset_keys.add(
            media_svc.build_canonical_item_asset_key(
                item.knowledge_entity_id
            )
        )

        legacy_key = media_svc.build_legacy_item_asset_key(
            item.name
        )

        if legacy_key:
            asset_keys.add(legacy_key)

    filters = []

    if asset_ids:
        filters.append(MediaAsset.id.in_(asset_ids))

    if asset_keys:
        filters.append(
            MediaAsset.asset_key.in_(asset_keys)
        )

    assets = (
        db.query(MediaAsset)
        .filter(or_(*filters))
        .all()
        if filters else []
    )

    by_id = {asset.id: asset for asset in assets}

    by_key = {
        asset.asset_key: asset
        for asset in assets
    }

    return {
        item.id: _canonical_item_descriptor(
            db,
            item,
            assets_by_id=by_id,
            assets_by_key=by_key,
        )
        for item in items
    }


def _legacy_loot_descriptor(db: Session, loot: LootModel) -> LocalMediaDescriptor:
    legacy_key = media_svc.build_loot_asset_key(loot)
    asset = (
        db.get(MediaAsset, loot.image_asset_id)
        if loot.image_asset_id is not None
        else media_svc.get_asset(db, legacy_key)
    )
    return _descriptor_for_asset(asset, fallback_key=legacy_key, label=loot.item_name)


def _item_media(descriptor: LocalMediaDescriptor, *, url: str) -> ItemMedia:
    return ItemMedia(
        status="available" if descriptor.status == "cached" else "unavailable",
        url=url if descriptor.status == "cached" else None,
    )


def _serve_item_media(
    request: Request,
    descriptor: LocalMediaDescriptor,
    *,
    include_placeholder: bool,
):
    if descriptor.status != "cached":
        return _unavailable_item_image(
            label=descriptor.fallback_label,
            asset_key=descriptor.asset_key,
            include_placeholder=include_placeholder,
            status=descriptor.status,
        )

    response = build_local_media_file_response(
        request,
        descriptor,
        default_media_type="image/gif",
        cache_max_age_seconds=settings.IMAGE_CACHE_MAX_AGE_SECONDS,
        extra_headers={
            "X-Image-Source": "local-media-asset",
            "X-Image-Status": "cached",
            "X-Asset-Key": descriptor.asset_key,
        },
    )
    if response is not None:
        return response
    return _unavailable_item_image(
        label=descriptor.fallback_label,
        asset_key=descriptor.asset_key,
        include_placeholder=include_placeholder,
        status="local_file_missing",
    )


@router.get("/legacy-loot/{loot_id}/image")
def get_legacy_loot_image(
    loot_id: int,
    request: Request,
    include_placeholder: bool = Query(True, alias="placeholder"),
):
    """Serve a legacy Loot image from its explicit, non-canonical namespace."""
    descriptor = _resolve_legacy_loot_media_descriptor(loot_id)
    return _serve_item_media(request, descriptor, include_placeholder=include_placeholder)


@router.get("/{canonical_id}/image")
def get_item_image(
    canonical_id: UUID,
    request: Request,
    include_placeholder: bool = Query(True, alias="placeholder"),
):
    """Serve canonical Item media by stable Knowledge identity only."""
    descriptor = _resolve_item_media_descriptor(canonical_id)
    return _serve_item_media(request, descriptor, include_placeholder=include_placeholder)

def _resolve_item_media_descriptor(canonical_id: UUID) -> LocalMediaDescriptor:
    """Resolve item media metadata in a short-lived DB session."""

    def _resolver(db: Session) -> LocalMediaDescriptor:
        item = (
            db.query(ExternalItemModel)
            .filter(
                ExternalItemModel.knowledge_entity_id == canonical_id,
            )
            .first()
        )
        if item is None:
            raise HTTPException(status_code=404, detail="Item not found")
        return _canonical_item_descriptor(db, item)

    return resolve_local_media_descriptor(
        _resolver,
        session_factory=SessionLocal,
        bridge_legacy_item=False,
    )


def _resolve_legacy_loot_media_descriptor(loot_id: int) -> LocalMediaDescriptor:
    def _resolver(db: Session) -> LocalMediaDescriptor:
        loot = db.get(LootModel, loot_id)
        if loot is None:
            raise HTTPException(status_code=404, detail="Loot item not found")
        return _legacy_loot_descriptor(db, loot)

    return resolve_local_media_descriptor(
        _resolver,
        session_factory=SessionLocal,
        bridge_legacy_item=False,
    )


def _unavailable_item_image(
    *,
    label: str,
    asset_key: str,
    include_placeholder: bool,
    status: str = "missing",
) -> Response:
    headers = {
        "Cache-Control": "public, max-age=300",
        "X-Image-Source": (
            "placeholder"
            if include_placeholder
            else "unavailable"
        ),
        "X-Image-Status": status,
        "X-Asset-Key": asset_key,
    }

    if not include_placeholder:
        raise HTTPException(
            status_code=404,
            detail="Item image unavailable",
            headers=headers,
        )

    return Response(
        content=_placeholder_svg(label),
        media_type="image/svg+xml",
        headers=headers,
    )


def _rank_item(query: str, item_name: str) -> tuple[int, float, str]:
    normalized_query = normalize_search_text(query)
    normalized_name = normalize_search_text(item_name)
    if normalized_name == normalized_query:
        return (0, -1.0, normalized_name)
    if normalized_name.startswith(normalized_query):
        return (1, -1.0, normalized_name)
    if normalized_query in normalized_name:
        return (2, -1.0, normalized_name)
    return (3, -SequenceMatcher(a=normalized_query, b=normalized_name).ratio(), normalized_name)


def _hunt_zones(creature: Creature | None) -> list[dict]:
    if creature is None:
        return []
    return [
        {
            "id": spawn.hunt_zone.id,
            "slug": spawn.hunt_zone.slug or normalize_search_text(spawn.hunt_zone.name).replace(" ", "-"),
            "name": spawn.hunt_zone.name,
            "city": spawn.hunt_zone.city,
            "min_level": None if spawn.hunt_zone.min_level == 0 else spawn.hunt_zone.min_level,
            "max_level": spawn.hunt_zone.max_level,
            "difficulty": spawn.hunt_zone.difficulty,
            "source_url": getattr(spawn.hunt_zone, "source_url", None),
        }
        for spawn in creature.spawn_locations or []
        if spawn.hunt_zone
    ]


def _canonical_item_drops(
    db: Session, item: ExternalItemModel,
    *, preloaded_relationships=None,
) -> list[ItemDropCreature]:
    if item.knowledge_entity_id is None:
        return []
    if preloaded_relationships is None:
        preloaded_relationships = [
            *KnowledgeGraphService.incoming(db, item.knowledge_entity_id, relationship_type="dropped_by"),
            *KnowledgeGraphService.outgoing(db, item.knowledge_entity_id, relationship_type="dropped_by"),
        ]

    relationships = public_relationships(
        db, preloaded_relationships,
    )
    unique_relationships = {relationship.relationship_id: relationship for relationship in relationships}
    target_ids = {
        relationship.target_entity_id
        for relationship in unique_relationships.values()
        if relationship.target_entity_id is not None
    }
    creatures = (
        db.query(Creature)
        .options(joinedload(Creature.spawn_locations).joinedload(SpawnLocation.hunt_zone))
        .filter(Creature.knowledge_entity_id.in_(target_ids))
        .all()
        if target_ids else []
    )
    creatures_by_knowledge_id = {creature.knowledge_entity_id: creature for creature in creatures}
    creature_ids = [creature.id for creature in creatures]
    legacy_rows = (
        db.query(LootModel)
        .filter(
            LootModel.creature_id.in_(creature_ids),
            LootModel.normalized_name == item.normalized_name,
        )
        .all()
        if creature_ids else []
    )
    legacy_by_creature_id = {row.creature_id: row for row in legacy_rows}

    return _materialize_canonical_item_drops(
        unique_relationships,
        creatures_by_knowledge_id,
        legacy_by_creature_id,
    )


def _materialize_canonical_item_drops(
    unique_relationships,
    creatures_by_knowledge_id,
    legacy_by_creature_id,
):
    drops: list[ItemDropCreature] = []
    for relationship in unique_relationships.values():
        creature = creatures_by_knowledge_id.get(relationship.target_entity_id)
        legacy = legacy_by_creature_id.get(creature.id) if creature else None
        drops.append(
            ItemDropCreature(
                creature_id=creature.id if creature else None,
                creature_name=creature.name if creature else relationship.target_name,
                creature_slug=creature.slug if creature else None,
                chance=legacy.percentage if legacy else None,
                rarity=legacy.rarity if legacy else None,
                min_amount=legacy.min_amount if legacy else None,
                max_amount=legacy.max_amount if legacy else None,
                is_boss=bool(creature.is_boss) if creature else False,
                hunt_zones=_hunt_zones(creature),
                relationship_id=relationship.relationship_id,
                knowledge_entity_id=relationship.target_entity_id,
                resolution_status=relationship.resolution_state,
                source_provider=relationship.contributing_providers[0] if relationship.contributing_providers else None,
            )
        )
    return drops


def _canonical_item_drops_many(
    db: Session,
    items: list[ExternalItemModel],
    relationships,
):
    unique_by_item = {}
    target_ids = set()

    for item in items:
        outgoing, incoming = relationships.get(
            item.knowledge_entity_id, ([], []),
        )

        visible = public_relationships(
            db, [*incoming, *outgoing],
        )

        unique = {
            relation.relationship_id: relation
            for relation in visible
        }

        unique_by_item[item.id] = unique

        target_ids.update(
            relation.target_entity_id
            for relation in unique.values()
            if relation.target_entity_id is not None
        )

    creatures = (
        db.query(Creature)
        .options(
            joinedload(Creature.spawn_locations)
            .joinedload(SpawnLocation.hunt_zone)
        )
        .filter(
            Creature.knowledge_entity_id.in_(target_ids)
        )
        .all()
        if target_ids else []
    )

    creatures_by_knowledge_id = {
        row.knowledge_entity_id: row
        for row in creatures
    }

    creature_ids = {row.id for row in creatures}

    names = {
        item.normalized_name
        for item in items
        if item.normalized_name is not None
    }

    name_filters = []

    if names:
        name_filters.append(
            LootModel.normalized_name.in_(names)
        )

    if any(
        item.normalized_name is None
        for item in items
    ):
        name_filters.append(
            LootModel.normalized_name.is_(None)
        )

    legacy_rows = (
        db.query(LootModel)
        .filter(
            LootModel.creature_id.in_(creature_ids),
            or_(*name_filters),
        )
        .all()
        if creature_ids and name_filters else []
    )

    legacy_by_pair = {}
    duplicate_pairs = set()

    for row in legacy_rows:
        key = (row.normalized_name, row.creature_id)

        if key in legacy_by_pair:
            duplicate_pairs.add(key)

        legacy_by_pair[key] = row

    result = {}

    for item in items:
        unique = unique_by_item[item.id]

        relevant_creature_ids = {
            creatures_by_knowledge_id[
                relation.target_entity_id
            ].id
            for relation in unique.values()
            if relation.target_entity_id
            in creatures_by_knowledge_id
        }

        # Preserve legacy behavior for ambiguous duplicate rows.
        if any(
            (item.normalized_name, creature_id)
            in duplicate_pairs
            for creature_id in relevant_creature_ids
        ):
            outgoing, incoming = relationships.get(
                item.knowledge_entity_id, ([], []),
            )

            result[item.id] = _canonical_item_drops(
                db, item,
                preloaded_relationships=[
                    *incoming, *outgoing,
                ],
            )
            continue

        legacy_by_creature_id = {
            creature_id: legacy_by_pair[
                (item.normalized_name, creature_id)
            ]
            for creature_id in relevant_creature_ids
            if (item.normalized_name, creature_id)
            in legacy_by_pair
        }

        result[item.id] = (
            _materialize_canonical_item_drops(
                unique,
                creatures_by_knowledge_id,
                legacy_by_creature_id,
            )
        )

    return result


def _record_name(value: object) -> str | None:
    if isinstance(value, str):
        return value.strip() or None
    if isinstance(value, dict):
        for key in ("name", "npc", "quest", "location"):
            candidate = value.get(key)
            if isinstance(candidate, str) and candidate.strip():
                return candidate.strip()
    return None


def _item_related_entities(db: Session, item: ExternalItemModel) -> list[ItemRelatedEntity]:
    """Resolve only canonical local targets, using one query per entity type."""
    npc_names = {
        normalize_search_text(name)
        for name in (
            _record_name(value)
            for value in [*(item.buy_from or []), *(item.sell_to or [])]
        )
        if name
    }
    quest_names = {
        normalize_search_text(name)
        for name in [*(item.rewards_from or []), *(item.required_for or [])]
        if isinstance(name, str) and name.strip()
    }
    raw_data = item.raw_data if isinstance(item.raw_data, dict) else {}
    raw_locations = raw_data.get("locations") or []
    location_names = {
        normalize_search_text(name)
        for name in (_record_name(value) for value in raw_locations)
        if name
    }
    rows: list[tuple[str, object]] = []
    if npc_names:
        rows.extend(("npc", row) for row in db.query(TibiaWikiNpc).filter(TibiaWikiNpc.normalized_name.in_(npc_names)).all())
    if quest_names:
        rows.extend(("quest", row) for row in db.query(TibiaWikiQuest).filter(TibiaWikiQuest.normalized_name.in_(quest_names)).all())
    if location_names:
        rows.extend(
            ("location", row)
            for row in public_location_query(db).filter(TibiaWikiLocation.normalized_name.in_(location_names)).all()
        )
    by_kind_and_name = {
        (kind, normalize_search_text(row.name)): row
        for kind, row in rows
        if getattr(row, "slug", None)
    }
    output: list[ItemRelatedEntity] = []
    for field, semantic in (
        (item.buy_from or [], "npc_sells_to_player"),
        (item.sell_to or [], "npc_buys_from_player"),
    ):
        for value in field:
            name = _record_name(value)
            row = by_kind_and_name.get(("npc", normalize_search_text(name or "")))
            if row is None:
                continue
            output.append(ItemRelatedEntity(
                kind="npc", name=row.name, slug=row.slug,
                canonical_id=row.knowledge_entity_id,
                semantic=semantic,
                price=value.get("price") if isinstance(value, dict) else None,
                currency=value.get("currency") if isinstance(value, dict) else None,
                qualifier=value.get("qualifier") if isinstance(value, dict) else None,
            ))
    emitted = {("npc", normalize_search_text(value.name)) for value in output}
    output.extend(
        ItemRelatedEntity(
            kind=kind, name=row.name, slug=row.slug,
            canonical_id=row.knowledge_entity_id,
        )
        for (kind, normalized), row in by_kind_and_name.items()
        if (kind, normalized) not in emitted
    )
    return output


def _build_canonical_item_result(
    db: Session, item: ExternalItemModel,
    *,
    preloaded_drops=None,
    preloaded_descriptor=None,
) -> ItemSearchResult:
    descriptor = (
        preloaded_descriptor
        if preloaded_descriptor is not None
        else _canonical_item_descriptor(db, item)
    )
    return ItemSearchResult(
        id=item.id,
        image_item_id=item.id,
        item_name=item.name,
        normalized_name=item.normalized_name or normalize_search_text(item.name),
        slug=item.slug or normalize_search_text(item.name).replace(" ", "-"),
        media=_item_media(
            descriptor,
            url=f"/api/v1/items/{item.knowledge_entity_id}/image?placeholder=false",
        ),
        source_url=item.source_url,
        knowledge_entity_id=item.knowledge_entity_id,
        **_item_provenance(item),
        item_type=item.type,
        category=item.category,
        data_version=item.data_version or 1,
        last_synced_at=item.last_synced_at,
        drops=(
            preloaded_drops
            if preloaded_drops is not None
            else _canonical_item_drops(db, item)
        ),
    )


def _build_canonical_item_results(
    db: Session, rows: list[ExternalItemModel],
) -> list[ItemSearchResult]:
    if not rows:
        return []

    relationships = KnowledgeGraphService.depth_one_many(
        db,
        [
            row.knowledge_entity_id
            for row in rows
            if row.knowledge_entity_id is not None
        ],
        relationship_type="dropped_by",
    )

    drops_by_item = _canonical_item_drops_many(
        db, rows, relationships,
    )

    descriptors = _canonical_item_descriptors(db, rows)

    return [
        _build_canonical_item_result(
            db, row,
            preloaded_drops=drops_by_item[row.id],
            preloaded_descriptor=descriptors[row.id],
        )
        for row in rows
    ]


@router.get("/highlights", response_model=List[ItemSearchResult])
def get_item_highlights(
    limit: int = Query(12, ge=1, le=50),
    db: Session = Depends(get_db),
):
    try:
        metadata = EntityMetadataService.get_highlights(db, entity_type="item", limit=limit)
        if not metadata:
            return []

        response: list[ItemSearchResult] = []
        for record in metadata:
            canonical = (
                db.query(ExternalItemModel)
                .filter(
                    ExternalItemModel.id == record.entity_id,
                    ExternalItemModel.knowledge_entity_id.isnot(None),
                )
                .first()
                if record.entity_id is not None
                else None
            )
            if canonical is not None:
                response.append(_build_canonical_item_result(db, canonical))
                continue
            drops = (
                db.query(LootModel)
                .options(joinedload(LootModel.creature))
                .filter(LootModel.normalized_name == record.entity_key)
                .limit(40)
                .all()
            )
            if not drops:
                continue
            response.append(_build_item_result(db, drops[0].item_name, drops, include_hunt_zones=False, max_drops=8))
        return response
    except Exception:
        return []


@router.get("/popular", response_model=List[ItemSearchResult])
def get_popular_items(
    limit: int = Query(12, ge=1, le=30),
    db: Session = Depends(get_db),
):
    """Return locally popular loot in stable activity order."""
    metadata = EntityMetadataService.get_popular(
        db,
        entity_type="item",
        limit=min(limit * 2, 60),
    )
    ids = [row.entity_id for row in metadata if row.entity_id is not None]
    canonical = (
        db.query(ExternalItemModel)
        .filter(
            ExternalItemModel.id.in_(ids),
            ExternalItemModel.knowledge_entity_id.isnot(None),
        )
        .all()
        if ids
        else []
    )
    by_id = {row.id: row for row in canonical}
    ordered_ids = [
        item_id for item_id in ids
        if item_id in by_id
    ][:limit]

    ordered_rows = [by_id[item_id] for item_id in ordered_ids]
    if len(ordered_rows) < limit:
        seen = {row.id for row in canonical}
        fallback = (
            db.query(ExternalItemModel)
            .filter(
                ExternalItemModel.knowledge_entity_id.isnot(None),
                ExternalItemModel.id.notin_(seen) if seen else True,
            )
            .order_by(ExternalItemModel.updated_at.desc().nullslast(), ExternalItemModel.id.asc())
            .limit(limit - len(ordered_rows))
            .all()
        )
        ordered_rows.extend(fallback)
    return _build_canonical_item_results(db, ordered_rows[:limit])


@router.get("/trending", response_model=List[ItemSearchResult])
def get_trending_items(
    limit: int = Query(12, ge=1, le=30),
    db: Session = Depends(get_db),
):
    """Return recently active canonical loot, with a deterministic local fallback."""
    cutoff = datetime.now(UTC) - timedelta(days=30)
    metadata = (
        db.query(EntityMetadata)
        .filter(
            EntityMetadata.entity_type == "item",
            EntityMetadata.entity_id.isnot(None),
            EntityMetadata.search_count > 0,
            EntityMetadata.last_viewed_at >= cutoff,
        )
        .order_by(EntityMetadata.last_viewed_at.desc(), EntityMetadata.search_count.desc(), EntityMetadata.id.asc())
        .limit(limit * 2)
        .all()
    )
    ids = [row.entity_id for row in metadata if row.entity_id is not None]
    rows = db.query(ExternalItemModel).filter(
        ExternalItemModel.id.in_(ids),
        ExternalItemModel.knowledge_entity_id.isnot(None),
    ).all() if ids else []
    by_id = {row.id: row for row in rows}
    ordered = [by_id[item_id] for item_id in ids if item_id in by_id]
    if len(ordered) < limit:
        seen = {row.id for row in ordered}
        fallback = db.query(ExternalItemModel).filter(
            ExternalItemModel.knowledge_entity_id.isnot(None),
            ExternalItemModel.id.notin_(seen) if seen else True,
        ).order_by(ExternalItemModel.updated_at.desc().nullslast(), ExternalItemModel.id.desc()).limit(limit - len(ordered)).all()
        ordered.extend(fallback)
    return _build_canonical_item_results(db, ordered[:limit])


@router.get("/", response_model=List[ItemSearchResult])
def search_items(
    search: str | None = Query(None, min_length=2, description="Search term for item name"),
    category: str | None = Query(None, min_length=1, max_length=100),
    item_type: str | None = Query(None, min_length=1, max_length=100),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """
    Search for items/loot by name.
    Returns grouped results sorted by exactness and fuzzy similarity.
    """
    canonical_query = db.query(ExternalItemModel).filter(ExternalItemModel.knowledge_entity_id.isnot(None))
    if search:
        canonical_query = canonical_query.filter(
            ExternalItemModel.normalized_name.contains(normalize_search_text(search))
        )
    if category:
        canonical_query = canonical_query.filter(ExternalItemModel.category.ilike(category))
    if item_type:
        canonical_query = canonical_query.filter(ExternalItemModel.type.ilike(item_type))
    canonical_match_count = canonical_query.count()
    ordered_canonical = canonical_query.order_by(ExternalItemModel.name.asc(), ExternalItemModel.id.asc())
    canonical_items = (
        ordered_canonical.limit(max(limit * 2, 40)).all()
        if search
        else ordered_canonical.offset(skip).limit(limit).all()
    )
    canonical_results = [_build_canonical_item_result(db, item) for item in canonical_items]
    if canonical_items:
        if search:
            EntityMetadataService.record_searches(
                db,
                entity_type="item",
                matches=[
                    (item.normalized_name, item.name, item.id)
                    for item in canonical_items
                ],
            )
            db.commit()
        else:
            return canonical_results
    if canonical_match_count and not search:
        return []
    if category or item_type:
        return []

    if not search:
        rows = (
            db.query(LootModel)
            .options(
                joinedload(LootModel.creature)
                .joinedload(Creature.spawn_locations)
                .joinedload(SpawnLocation.hunt_zone)
            )
            .filter(LootModel.normalized_name.isnot(None))
            .limit(500)
            .all()
        )
        grouped: dict[str, list[LootModel]] = {}
        for row in rows:
            key = row.normalized_name or normalize_search_text(row.item_name)
            grouped.setdefault(key, []).append(row)
        ranked_keys = sorted(grouped.keys(), key=lambda key: _rank_item(grouped[key][0].item_name, grouped[key][0].item_name))
        selected_keys = ranked_keys[skip: skip + limit]
        return [_build_item_result(db, grouped[key][0].item_name, grouped[key]) for key in selected_keys]

    normalized_search = normalize_search_text(search)
    query = (
        db.query(LootModel)
        .options(
            joinedload(LootModel.creature)
            .joinedload(Creature.spawn_locations)
            .joinedload(SpawnLocation.hunt_zone)
        )
        .filter(LootModel.normalized_name.isnot(None))
        .filter(LootModel.normalized_name.contains(normalized_search))
    )
    candidate_rows = query.limit(max(limit * 8, 40)).all()
    if not candidate_rows:
        candidate_rows = (
            db.query(LootModel)
            .options(
                joinedload(LootModel.creature)
                .joinedload(Creature.spawn_locations)
                .joinedload(SpawnLocation.hunt_zone)
            )
            .limit(200)
            .all()
        )

    grouped: dict[str, list[LootModel]] = {}
    for row in candidate_rows:
        key = row.normalized_name or normalize_search_text(row.item_name)
        grouped.setdefault(key, []).append(row)

    ranked_keys = sorted(
        grouped.keys(),
        key=lambda key: _rank_item(search, grouped[key][0].item_name),
    )
    selected_keys = ranked_keys[: max(limit * 2, 40)]
    EntityMetadataService.record_searches(
        db,
        entity_type="item",
        matches=[(key, grouped[key][0].item_name, None) for key in selected_keys],
    )
    db.commit()
    combined: dict[str, ItemSearchResult] = {
        result.normalized_name: result
        for result in canonical_results
    }
    for key in selected_keys:
        result = _build_item_result(db, grouped[key][0].item_name, grouped[key])
        combined.setdefault(normalize_search_text(result.item_name), result)
    ranked_results = sorted(
        combined.values(),
        key=lambda result: _rank_item(search, result.item_name),
    )
    return ranked_results[skip: skip + limit]


@router.get("/{item_identifier}", response_model=ItemDetail)
def get_item_detail(
    item_identifier: str,
    response: Response,
    db: Session = Depends(get_db),
):
    """Get item detail exclusively from local PostgreSQL records."""
    normalized_identifier = normalize_search_text(item_identifier.replace("-", " ").replace("_", " "))
    canonical_query = db.query(ExternalItemModel).filter(ExternalItemModel.knowledge_entity_id.isnot(None))
    if item_identifier.isdigit():
        numeric_identifier = int(item_identifier)
        canonical_query = canonical_query.filter(
            or_(
                ExternalItemModel.id == numeric_identifier,
                ExternalItemModel.item_id == numeric_identifier,
                ExternalItemModel.external_id == item_identifier,
            )
        )
    else:
        canonical_query = canonical_query.filter(
            or_(
                ExternalItemModel.slug == item_identifier,
                ExternalItemModel.normalized_name == normalized_identifier,
            )
        )
    canonical = canonical_query.order_by(ExternalItemModel.id.asc()).first()
    if canonical is not None:
        drops = _canonical_item_drops(db, canonical)
        top_drop = max((drop.chance for drop in drops if drop.chance is not None), default=None)
        rarity = next((drop.rarity for drop in drops if drop.rarity), None)
        if canonical.last_synced_at:
            response.headers["X-Last-Synced-At"] = canonical.last_synced_at.isoformat()
        canonical_slug = canonical.slug or normalize_search_text(canonical.name).replace(" ", "-")
        response.headers["X-Canonical-Slug"] = canonical_slug
        return ItemDetail(
            id=canonical.id,
            item_name=canonical.name,
            normalized_name=canonical.normalized_name or normalize_search_text(canonical.name),
            slug=canonical_slug,
            media=_item_media(
                _canonical_item_descriptor(db, canonical),
                url=f"/api/v1/items/{canonical.knowledge_entity_id}/image?placeholder=false",
            ),
            source_url=canonical.source_url,
            rarity=rarity,
            drop_chance=top_drop,
            knowledge_entity_id=canonical.knowledge_entity_id,
            **_item_provenance(canonical),
            data_version=canonical.data_version or 1,
            last_synced_at=canonical.last_synced_at,
            game_item_id=canonical.item_id,
            item_class=canonical.item_class,
            item_type=canonical.type,
            category=canonical.category,
            weight=canonical.weight,
            value=canonical.value,
            level_requirement=canonical.level_required,
            vocation_requirements=list(canonical.vocation_requirements or []),
            attack=canonical.attack,
            defense=canonical.defense,
            armor=canonical.armor,
            range=canonical.range,
            slots=list(canonical.slots or []),
            imbuement_slots=canonical.imbuement_slots,
            attributes=dict(canonical.attributes or {}),
            resistances=dict(canonical.resistances or {}),
            bonuses=dict(canonical.bonuses or {}),
            description=canonical.description,
            notes=canonical.notes,
            buy_from=list(canonical.buy_from or []),
            sell_to=list(canonical.sell_to or []),
            rewards_from=list(canonical.rewards_from or []),
            required_for=list(canonical.required_for or []),
            related_entities=_item_related_entities(db, canonical),
            drops=drops,
        )

    local_query = (
        db.query(LootModel)
        .options(
            joinedload(LootModel.creature)
            .joinedload(Creature.spawn_locations)
            .joinedload(SpawnLocation.hunt_zone)
        )
    )
    if item_identifier.isdigit():
        item_id = int(item_identifier)
        local_by_id = local_query.filter(or_(
            LootModel.id == item_id,
            LootModel.external_id == item_identifier,
        )).first()
    else:
        display_identifier = item_identifier.replace("-", " ").replace("_", " ").strip()
        local_by_id = local_query.filter(or_(
            LootModel.normalized_name == normalized_identifier,
            func.lower(LootModel.item_name) == display_identifier.lower(),
        )).first()
        if local_by_id is None:
            first_token = normalized_identifier.split(" ", 1)[0]
            candidates = local_query.filter(or_(
                LootModel.normalized_name.contains(first_token),
                LootModel.item_name.ilike(f"{first_token}%"),
            )).limit(500).all()
            local_by_id = next((
                row for row in candidates
                if normalize_search_text(row.item_name) == normalized_identifier
                or normalize_search_text(row.normalized_name) == normalized_identifier
            ), None)

    if local_by_id:
        legacy_slug = normalize_search_text(local_by_id.item_name).replace(" ", "-")
        response.headers["X-Canonical-Slug"] = legacy_slug
        all_rows = (
            db.query(LootModel)
            .options(
                joinedload(LootModel.creature)
                .joinedload(Creature.spawn_locations)
                .joinedload(SpawnLocation.hunt_zone)
            )
            .filter(LootModel.normalized_name == local_by_id.normalized_name)
            .all()
        )
        mapped = _build_item_result(db, local_by_id.item_name, all_rows)
        top_drop = max((drop.chance for drop in mapped.drops if drop.chance is not None), default=None)
        rarity = next((drop.rarity for drop in mapped.drops if drop.rarity), None)
        EntityMetadataService.record_searches(
            db,
            entity_type="item",
            matches=[(mapped.normalized_name, mapped.item_name, None)],
        )
        db.commit()
        return ItemDetail(
            id=local_by_id.id,
            item_name=mapped.item_name,
            normalized_name=mapped.normalized_name,
            slug=legacy_slug,
            media=mapped.media,
            source_url=mapped.source_url,
            rarity=rarity,
            drop_chance=top_drop,
            drops=mapped.drops,
        )

    raise HTTPException(status_code=404, detail="Item not found")


def _build_item_result(
    db: Session,
    item_name: str,
    drops: list[LootModel],
    *,
    include_hunt_zones: bool = True,
    max_drops: int | None = None,
) -> ItemSearchResult:
    related_drops: list[ItemDropCreature] = []
    seen_creature_ids: set[int] = set()
    for drop in sorted(drops, key=lambda item: (item.percentage is None, -(item.percentage or 0))):
        if max_drops is not None and len(related_drops) >= max_drops:
            break
        if not drop.creature or drop.creature.id in seen_creature_ids:
            continue
        seen_creature_ids.add(drop.creature.id)
        hunt_zones = []
        if include_hunt_zones:
            for spawn in drop.creature.spawn_locations or []:
                if spawn.hunt_zone:
                    hunt_zones.append({
                        "id": spawn.hunt_zone.id,
                        "slug": spawn.hunt_zone.slug or normalize_search_text(spawn.hunt_zone.name).replace(" ", "-"),
                        "name": spawn.hunt_zone.name,
                        "city": spawn.hunt_zone.city,
                        "min_level": None if spawn.hunt_zone.min_level == 0 else spawn.hunt_zone.min_level,
                        "max_level": spawn.hunt_zone.max_level,
                        "difficulty": spawn.hunt_zone.difficulty,
                        "source_url": getattr(spawn.hunt_zone, "source_url", None),
                    })
        related_drops.append(ItemDropCreature(
            creature_id=drop.creature.id,
            creature_name=drop.creature.name,
            creature_slug=getattr(drop.creature, "slug", None),
            chance=drop.percentage,
            rarity=drop.rarity,
            min_amount=drop.min_amount,
            max_amount=drop.max_amount,
            is_boss=bool(drop.creature.is_boss),
            hunt_zones=hunt_zones,
        ))
    sample = drops[0]
    descriptor = _legacy_loot_descriptor(db, sample)
    return ItemSearchResult(
        id=sample.id,
        image_item_id=sample.id,
        item_name=item_name,
        normalized_name=sample.normalized_name or normalize_search_text(item_name),
        slug=normalize_search_text(item_name).replace(" ", "-"),
        media=_item_media(
            descriptor,
            url=f"/api/v1/items/legacy-loot/{sample.id}/image?placeholder=false",
        ),
        source_url=sample.source_url,
        item_type=sample.item_type,
        drops=related_drops,
    )
