"""Persist and query locally cached creature details without losing local metadata."""
from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Iterable, Optional

from sqlalchemy.orm import Session, selectinload
from sqlalchemy import case, func, or_

from app.models import Creature, HuntZone, Loot, SpawnLocation
from app.knowledge.services.hunt_zone_relationships import ExactHuntZoneIndex
from app.services.creature_category_service import (
    canonicalize_creature_category,
    creature_category_expression,
)
from app.services.entity_metadata_service import EntityMetadataService
from app.services.bestiary_source import _is_semantic_empty_text
from app.services.text_utils import normalize_search_text, slugify


def _merge_list(existing: Optional[list[Any]], incoming: Optional[Iterable[Any]]) -> list[Any]:
    values: list[Any] = []
    seen: set[str] = set()
    for source in [existing or [], list(incoming or [])]:
        for item in source:
            key = normalize_search_text(str(item))
            if not key or key in seen:
                continue
            seen.add(key)
            values.append(item)
    return values


def _copy_if_present(target: Creature, payload: dict[str, Any], field: str) -> None:
    value = payload.get(field)
    if value not in (None, "", []):
        setattr(target, field, value)


def _ensure_hunt_zone(
    db: Session,
    location_name: str,
    exact_index: ExactHuntZoneIndex,
) -> HuntZone | None:
    normalized_name = normalize_search_text(location_name)
    zone = db.query(HuntZone).filter(HuntZone.normalized_name == normalized_name).first()
    if not zone:
        candidates = exact_index.candidates(location_name)
        if len(candidates) != 1:
            # Creature location strings range from canonical place names to
            # prose and category pages. Preserve them on Creature for Knowledge
            # normalization; never create a domain identity from text alone.
            return None
        entity = candidates[0]
        zone = db.query(HuntZone).filter(HuntZone.knowledge_entity_id == entity.uuid).first()
        if zone is not None:
            return zone
        zone = HuntZone(
            name=location_name,
            normalized_name=normalized_name,
            slug=entity.slug,
            min_level=None,
            source_name="tibiawiki",
            source_url=None,
            description=None,
            knowledge_entity_id=entity.uuid,
            last_synced_at=datetime.now(UTC),
        )
        db.add(zone)
        db.flush()
    elif not zone.name:
        zone.name = location_name
    return zone


def upsert_creature_payload(db: Session, payload: dict[str, Any]) -> Creature:
    normalized_name = normalize_search_text(payload.get("name"))
    creature = db.query(Creature).filter(Creature.normalized_name == normalized_name).first()
    if not creature and payload.get("id") is not None:
        creature = db.query(Creature).filter(Creature.id == payload["id"]).first()

    if not creature:
        creature = Creature(
            id=payload.get("id"),
            name=payload.get("name"),
            hitpoints=payload.get("hitpoints"),
            experience=payload.get("experience"),
        )
        db.add(creature)
        db.flush()

    creature.name = payload.get("name") or creature.name
    creature.normalized_name = normalized_name
    creature.slug = payload.get("slug") or slugify(creature.name)
    incoming_external_id = payload.get("external_id")
    if incoming_external_id not in (None, ""):
        creature.external_id = str(incoming_external_id)
    elif creature.external_id is None and payload.get("id") is not None:
        # Legacy bestiary payloads use a deterministic compatibility ID.
        # Keep it only until Knowledge normalization supplies the real
        # MediaWiki page ID; never overwrite that stable identity later.
        creature.external_id = str(payload["id"])
    creature.source_name = payload.get("source_name") or creature.source_name or "tibiawiki"
    creature.source_url = payload.get("source_url") or creature.source_url

    for field in [
        "article",
        "plural",
        "hitpoints",
        "experience",
        "armor",
        "speed",
        "max_damage",
        "summon_cost",
        "convince_cost",
        "difficulty",
        "occurrence",
        "is_boss",
        "loot_value",
        "description",
        "behavior",
        "strategy",
        "notes",
        "bestiary_class",
        "bestiary_level",
        "charm_points",
        "classification",
        "creature_class",
        "primary_type",
    ]:
        _copy_if_present(creature, payload, field)

    # Historical legacy imports sometimes stored provider unknown
    # numeric values as zero. Clear only those explicitly identified by the
    # current parser; do not clear legitimate provider zeros.
    source_unknown_fields = set(
        payload.get("source_unknown_fields") or []
    )
    protected = set(getattr(creature, "protected_fields", None) or [])
    for field in (
        "hitpoints",
        "experience",
        "armor",
        "speed",
        "max_damage",
    ):
        if (
            field in source_unknown_fields
            and field not in protected
            and getattr(creature, field, None) == 0
        ):
            setattr(creature, field, None)

    source_clear_fields = set(
        payload.get("source_clear_fields") or []
    )
    source_blank_fields = set(
        payload.get("source_blank_fields") or []
    )

    for field in (
        "behavior",
        "strategy",
        "description",
        "notes",
    ):
        if field in protected:
            continue

        if field in source_clear_fields:
            setattr(
                creature,
                field,
                None,
            )
            continue

        if (
            field in source_blank_fields
            and _is_semantic_empty_text(
                getattr(creature, field)
            )
            and getattr(creature, field) is not None
        ):
            setattr(
                creature,
                field,
                None,
            )

    # Repair only the exact historical strategy->behavior fingerprint.
    parsed_strategy = payload.get("strategy")
    if (
        "behavior" not in protected
        and payload.get("behavior") is None
        and parsed_strategy not in (None, "")
        and creature.behavior == parsed_strategy
    ):
        creature.behavior = None

    # Only overwrite image_url when not locked by admin
    if not getattr(creature, "image_locked", False):
        _copy_if_present(creature, payload, "image_url")

    creature.data_sources = _merge_list(creature.data_sources, payload.get("data_sources"))
    creature.missing_fields = list(payload.get("missing_fields") or [])
    creature.related_tasks = _merge_list(creature.related_tasks, payload.get("related_tasks"))

    missing_fields = set(
        payload.get("missing_fields") or []
    )

    if "locations" not in protected:
        if "locations" in source_clear_fields:
            creature.locations = []
        elif (
            "locations" in source_blank_fields
            and creature.locations
            and all(
                _is_semantic_empty_text(value)
                for value in creature.locations
            )
        ):
            creature.locations = []
        elif (
            "locations" in payload
            and "locations" not in missing_fields
        ):
            # Current TibiaWiki evidence is authoritative here. Do not merge
            # stale historical locations back into corrected source values.
            creature.locations = list(
                payload.get("locations") or []
            )

    creature.raw_data = payload
    creature.last_synced_at = datetime.now(UTC)

    from app.services.loot_occurrence_matching import (
        match_loot_occurrences,
    )

    loot_payloads = [
        loot_payload
        for loot_payload in payload.get("loot_items") or []
        if normalize_search_text(
            loot_payload.get("item_name")
        )
    ]

    def storage_loot_matches(loot, loot_payload) -> bool:
        item_name = loot_payload.get("item_name")
        normalized_name = normalize_search_text(item_name)

        if item_name and loot.item_name != item_name:
            return False

        if (
            normalized_name
            and loot.normalized_name != normalized_name
        ):
            return False

        if (
            loot_payload.get("id") is not None
            and loot.external_id != str(loot_payload["id"])
        ):
            return False

        if (
            loot_payload.get("rarity")
            and loot.rarity != loot_payload["rarity"]
        ):
            return False

        if (
            loot_payload.get("percentage") is not None
            and loot.percentage != loot_payload["percentage"]
        ):
            return False

        if loot_payload.get("min_amount") is not None:
            if loot.min_amount != loot_payload["min_amount"]:
                return False
        elif loot.min_amount is None:
            return False

        if loot_payload.get("max_amount") is not None:
            if loot.max_amount != loot_payload["max_amount"]:
                return False
        elif loot.max_amount is None:
            return False

        if (
            loot_payload.get("item_value") is not None
            and loot.item_value != loot_payload["item_value"]
        ):
            return False

        if (
            loot_payload.get("item_type")
            and loot.item_type != loot_payload["item_type"]
        ):
            return False

        if (
            not getattr(loot, "item_image_locked", False)
            and loot_payload.get("item_image_url")
            and loot.item_image_url
            != loot_payload["item_image_url"]
        ):
            return False

        if (
            loot_payload.get("source_url")
            and loot.source_url != loot_payload["source_url"]
        ):
            return False

        return True

    matches = match_loot_occurrences(
        existing_rows=list(creature.loot_items),
        incoming_rows=loot_payloads,
        existing_key=lambda loot: (
            loot.normalized_name
            or normalize_search_text(loot.item_name)
        ),
        incoming_key=lambda loot_payload: normalize_search_text(
            loot_payload.get("item_name")
        ),
        exact_match=storage_loot_matches,
    )

    for loot_payload, loot in matches:
        normalized_loot_name = normalize_search_text(
            loot_payload.get("item_name")
        )

        if loot is None:
            loot = Loot(
                creature_id=creature.id,
                item_name=loot_payload.get("item_name"),
            )
            db.add(loot)
            creature.loot_items.append(loot)

        loot.item_name = (
            loot_payload.get("item_name")
            or loot.item_name
        )
        loot.normalized_name = normalized_loot_name

        loot.external_id = (
            str(loot_payload.get("id"))
            if loot_payload.get("id") is not None
            else loot.external_id
        )

        loot.rarity = (
            loot_payload.get("rarity")
            or loot.rarity
        )

        loot.percentage = (
            loot_payload.get("percentage")
            if loot_payload.get("percentage") is not None
            else loot.percentage
        )

        if loot_payload.get("min_amount") is not None:
            loot.min_amount = loot_payload["min_amount"]
        elif loot.min_amount is None:
            loot.min_amount = 1

        if loot_payload.get("max_amount") is not None:
            loot.max_amount = loot_payload["max_amount"]
        elif loot.max_amount is None:
            loot.max_amount = 1

        loot.item_value = (
            loot_payload.get("item_value")
            if loot_payload.get("item_value") is not None
            else loot.item_value
        )

        loot.item_type = (
            loot_payload.get("item_type")
            or loot.item_type
        )

        if not getattr(
            loot,
            "item_image_locked",
            False,
        ):
            loot.item_image_url = (
                loot_payload.get("item_image_url")
                or loot.item_image_url
            )

        loot.source_url = (
            loot_payload.get("source_url")
            or loot.source_url
        )

        loot.raw_data = loot_payload

    existing_spawn_links = {spawn.hunt_zone.normalized_name: spawn for spawn in creature.spawn_locations if spawn.hunt_zone}
    hunt_zone_index = ExactHuntZoneIndex.build(db)
    for location in creature.locations or []:
        zone = _ensure_hunt_zone(db, location, hunt_zone_index)
        if zone is None:
            continue
        if zone.normalized_name in existing_spawn_links:
            continue
        db.add(SpawnLocation(creature_id=creature.id, hunt_zone_id=zone.id, quantity="Unknown"))

    EntityMetadataService.update_sync_timestamp(
        db,
        entity_type="creature",
        entity_key=creature.normalized_name,
        display_name=creature.name,
        entity_id=creature.id,
    )
    db.flush()
    return creature


def get_cached_creature_by_id(db: Session, creature_id: int, *, include_hidden: bool = False) -> Optional[Creature]:
    query = db.query(Creature)
    if not include_hidden:
        query = query.filter(Creature.is_hidden == False)
    return (
        query
        .options(
            selectinload(Creature.loot_items),
            selectinload(Creature.spawn_locations).selectinload(SpawnLocation.hunt_zone),
        )
        .filter(Creature.id == creature_id)
        .first()
    )


def get_cached_creature_by_name(db: Session, creature_name: str, *, include_hidden: bool = False) -> Optional[Creature]:
    normalized_name = normalize_search_text(creature_name)
    query = db.query(Creature)
    if not include_hidden:
        query = query.filter(Creature.is_hidden == False)
    return (
        query
        .options(
            selectinload(Creature.loot_items),
            selectinload(Creature.spawn_locations).selectinload(SpawnLocation.hunt_zone),
        )
        .filter(Creature.normalized_name == normalized_name)
        .first()
    )


def get_cached_creature_by_slug(db: Session, creature_slug: str, *, include_hidden: bool = False) -> Optional[Creature]:
    normalized_slug = (creature_slug or "").strip().lower()
    query = db.query(Creature)
    if not include_hidden:
        query = query.filter(Creature.is_hidden == False)
    return (
        query
        .options(
            selectinload(Creature.loot_items),
            selectinload(Creature.spawn_locations).selectinload(SpawnLocation.hunt_zone),
        )
        .filter(Creature.slug == normalized_slug)
        .first()
    )


def resolve_cached_creature(db: Session, identifier: str, *, include_hidden: bool = False) -> Optional[Creature]:
    raw = (identifier or "").strip()
    if not raw:
        return None

    if raw.isdigit():
        creature = get_cached_creature_by_id(db, int(raw), include_hidden=include_hidden)
        if creature:
            return creature

    slug_candidate = raw.replace(" ", "-").replace("_", "-").strip().lower()
    slug_variants = {
        slug_candidate,
        slug_candidate.replace("-", "_"),
        raw.strip().lower(),
    }

    query = db.query(Creature)
    if not include_hidden:
        query = query.filter(Creature.is_hidden == False)
    creature = (
        query
        .options(
            selectinload(Creature.loot_items),
            selectinload(Creature.spawn_locations).selectinload(SpawnLocation.hunt_zone),
        )
        .filter(or_(*[Creature.slug == variant for variant in slug_variants if variant]))
        .first()
    )
    if creature:
        return creature

    normalized_name = normalize_search_text(raw.replace("-", " ").replace("_", " "))
    query = db.query(Creature)
    if not include_hidden:
        query = query.filter(Creature.is_hidden == False)
    creature = (
        query
        .options(
            selectinload(Creature.loot_items),
            selectinload(Creature.spawn_locations).selectinload(SpawnLocation.hunt_zone),
        )
        .filter(Creature.normalized_name == normalized_name)
        .first()
    )
    if creature:
        return creature

    query = db.query(Creature)
    if not include_hidden:
        query = query.filter(Creature.is_hidden == False)
    return (
        query
        .options(
            selectinload(Creature.loot_items),
            selectinload(Creature.spawn_locations).selectinload(SpawnLocation.hunt_zone),
        )
        .filter(Creature.name.ilike(raw))
        .first()
    )


def list_cached_creatures(
    db: Session,
    *,
    search: Optional[str],
    category: Optional[str],
    is_boss: Optional[bool],
    skip: int,
    limit: int,
    sort_by: str,
    sort_order: str,
    include_hidden: bool = False,
) -> list[Creature]:
    query = db.query(Creature)
    relevance_order = None

    if search:
        normalized = normalize_search_text(search)
        query = query.filter(
            Creature.normalized_name.contains(
                normalized,
                autoescape=True,
            )
        )

        if sort_by == "name":
            relevance_order = case(
                (Creature.normalized_name == normalized, 0),
                (
                    Creature.normalized_name.startswith(
                        normalized,
                        autoescape=True,
                    ),
                    1,
                ),
                else_=2,
            )
    if category:
        canonical_category = canonicalize_creature_category(
            category
        )
        if canonical_category is None:
            return []
        query = query.filter(
            creature_category_expression()
            == canonical_category
        )
    if is_boss is not None:
        query = query.filter(Creature.is_boss == is_boss)
    if not include_hidden:
        query = query.filter(Creature.is_hidden == False)

    sort_column = {
        "experience": Creature.experience,
        "hitpoints": Creature.hitpoints,
    }.get(sort_by, Creature.name)

    difficulty_order = case(
        (func.lower(Creature.difficulty) == "harmless", 0),
        (func.lower(Creature.difficulty) == "trivial", 1),
        (func.lower(Creature.difficulty) == "easy", 2),
        (func.lower(Creature.difficulty) == "medium", 3),
        (func.lower(Creature.difficulty) == "hard", 4),
        (func.lower(Creature.difficulty) == "challenging", 5),
        (func.lower(Creature.difficulty) == "extreme", 6),
        else_=-1,
    )

    if relevance_order is not None:
        query = query.order_by(
            relevance_order.asc(),
            func.length(Creature.normalized_name).asc(),
            Creature.name.asc(),
        )
    elif sort_by == "difficulty":
        query = query.order_by(
            difficulty_order.desc()
            if sort_order == "desc"
            else difficulty_order.asc(),
            Creature.name.asc(),
        )
    else:
        query = query.order_by(
            sort_column.desc().nullslast()
            if sort_order == "desc"
            else sort_column.asc().nullslast(),
            Creature.name.asc(),
        )

    return query.offset(skip).limit(limit).all()
