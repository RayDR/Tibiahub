"""Creature identity resolution and Cyclopedia bridge."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.knowledge.adapters.protocol import KnowledgeNormalizationResult
from app.knowledge.dto import CreatureKnowledgeDTO
from app.knowledge.events import KnowledgeEventType, emit_event
from app.knowledge.indexing import normalize_name
from app.knowledge.metadata import refresh_search_metadata
from app.knowledge.models import (
    KnowledgeDocument,
    KnowledgeEntity,
    KnowledgeEntityAlias,
    KnowledgeExternalMapping,
)
from app.knowledge.schemas import KnowledgeEntityCreate
from app.knowledge.services.entities import (
    DuplicateKnowledgeAliasError,
    DuplicateKnowledgeEntityError,
    KnowledgeEntityService,
)
from app.knowledge.services.failures import InvalidNormalizationContractError
from app.knowledge.services.item_relationships import link_creature_loot
from app.models import Creature, Element, Loot
from app.models.creature import creature_resistances, creature_weaknesses
from app.services.entity_metadata_service import EntityMetadataService
from app.services.bestiary_source import (
    _extract_wiki_section,
    _is_semantic_empty_text,
    _strip_strategy_section_markup,
)
from app.services.text_utils import normalize_search_text


class CreatureIdentityConflictError(InvalidNormalizationContractError):
    code = "creature_identity_conflict"
    safe_message = "The creature identity conflicts with an existing canonical record."


@dataclass(frozen=True, slots=True)
class CreatureNormalizationApplied:
    status: str
    entity_uuid: UUID
    aliases_created: int
    warnings: int
    metrics: dict[str, int]


def _mapped_entity(
    db: Session,
    *,
    provider_code: str,
    external_id: str,
) -> tuple[KnowledgeEntity | None, KnowledgeExternalMapping | None]:
    mapping = (
        db.query(KnowledgeExternalMapping)
        .filter_by(provider_id=provider_code, entity_type_id="creature", external_id=external_id)
        .first()
    )
    return (mapping.entity if mapping else None), mapping


def _assert_boss_compatibility(db: Session, entity: KnowledgeEntity, dto: CreatureKnowledgeDTO) -> None:
    creature = (
        db.query(Creature)
        .filter(
            (Creature.knowledge_entity_id == entity.uuid)
            | (Creature.normalized_name == normalize_search_text(dto.canonical_name))
        )
        .first()
    )
    if creature is not None and bool(creature.is_boss) != dto.is_boss:
        raise CreatureIdentityConflictError()


def _ensure_mapping(
    db: Session,
    *,
    provider_code: str,
    external_id: str,
    entity: KnowledgeEntity,
    metadata: dict,
) -> KnowledgeExternalMapping:
    existing = (
        db.query(KnowledgeExternalMapping)
        .filter_by(provider_id=provider_code, entity_type_id="creature", external_id=external_id)
        .first()
    )
    if existing is not None:
        if existing.entity_uuid != entity.uuid:
            raise CreatureIdentityConflictError()
        existing.provider_metadata = dict(metadata)
        return existing
    mapping = KnowledgeExternalMapping(
        provider_id=provider_code,
        entity_type_id="creature",
        external_id=external_id,
        entity_uuid=entity.uuid,
        provider_metadata=dict(metadata),
    )
    try:
        with db.begin_nested():
            db.add(mapping)
            db.flush()
    except IntegrityError:
        existing = (
            db.query(KnowledgeExternalMapping)
            .filter_by(provider_id=provider_code, entity_type_id="creature", external_id=external_id)
            .one_or_none()
        )
        if existing is None or existing.entity_uuid != entity.uuid:
            raise CreatureIdentityConflictError()
        return existing
    return mapping


def _resolve_or_create_entity(
    db: Session,
    result: KnowledgeNormalizationResult,
    dto: CreatureKnowledgeDTO,
) -> tuple[KnowledgeEntity, bool]:
    if not result.provider_code or not result.external_id or result.candidate is None:
        raise InvalidNormalizationContractError()
    entity, _mapping = _mapped_entity(
        db,
        provider_code=result.provider_code,
        external_id=result.external_id,
    )
    if entity is not None:
        _assert_boss_compatibility(db, entity, dto)
        return entity, False

    entity = KnowledgeEntityService.resolve(db, "creature", dto.canonical_name)
    if entity is not None:
        _assert_boss_compatibility(db, entity, dto)
        return entity, False

    candidate = result.candidate
    entity = KnowledgeEntityService.create(
        db,
        KnowledgeEntityCreate(
            entity_type="creature",
            canonical_name=candidate.canonical_name,
            language_neutral_id=candidate.language_neutral_id,
            aliases=list(candidate.aliases),
            status=candidate.status,
            source_priority=candidate.source_priority,
            visibility=candidate.visibility,
            search_weight=candidate.search_weight,
        ),
    )
    return entity, True


def _update_entity(
    db: Session,
    entity: KnowledgeEntity,
    result: KnowledgeNormalizationResult,
) -> tuple[bool, int, int]:
    candidate = result.candidate
    if candidate is None:
        raise InvalidNormalizationContractError()
    changed = False
    warnings = len(result.warnings)
    if candidate.source_priority <= entity.source_priority:
        for field, value in (
            ("canonical_name", candidate.canonical_name),
            ("slug", normalize_search_text(candidate.canonical_name).replace(" ", "-")),
            ("status", candidate.status),
            ("source_priority", candidate.source_priority),
            ("visibility", candidate.visibility),
            ("search_weight", candidate.search_weight),
        ):
            if value not in (None, "") and getattr(entity, field) != value:
                setattr(entity, field, value)
                changed = True
    existing_aliases = {
        alias.normalized_alias
        for alias in db.query(KnowledgeEntityAlias).filter(KnowledgeEntityAlias.entity_uuid == entity.uuid).all()
    }
    aliases_created = 0
    for alias in candidate.aliases:
        normalized = normalize_name(alias)
        if not normalized or normalized in existing_aliases:
            continue
        try:
            KnowledgeEntityService.add_alias(db, entity, alias)
            existing_aliases.add(normalized)
            aliases_created += 1
        except (DuplicateKnowledgeAliasError, DuplicateKnowledgeEntityError):
            warnings += 1
    if aliases_created:
        changed = True
    refresh_search_metadata(entity)
    return changed, aliases_created, warnings


def _apply_creature_damage_modifiers(
    db: Session,
    creature: Creature,
    dto: CreatureKnowledgeDTO,
    protected_fields: set[str],
) -> bool:
    if protected_fields.intersection(
        {"elements", "damage_modifiers", "weaknesses", "resistances"}
    ):
        return False

    states = dto.provider_metadata.get("damage_modifier_states")
    if not isinstance(states, dict):
        return False

    changed = False
    for element_name, state in states.items():
        if (
            not isinstance(element_name, str)
            or not isinstance(state, str)
            or state not in {"known", "unknown"}
        ):
            continue

        element = db.query(Element).filter_by(name=element_name).one_or_none()
        percentage = dto.elements.get(element_name)
        if state == "known" and (
            not isinstance(percentage, int)
            or isinstance(percentage, bool)
            or percentage < 0
        ):
            continue

        if element is None:
            if state == "unknown" or percentage == 100:
                continue
            element = Element(name=element_name)
            db.add(element)
            db.flush()

        target_table = (
            creature_weaknesses
            if state == "known" and percentage > 100
            else creature_resistances
            if state == "known" and percentage < 100
            else None
        )

        for table in (creature_weaknesses, creature_resistances):
            if table is target_table:
                continue
            result = db.execute(
                delete(table).where(
                    table.c.creature_id == creature.id,
                    table.c.element_id == element.id,
                )
            )
            changed = changed or bool(result.rowcount)

        if target_table is None:
            continue

        current = db.execute(
            select(target_table.c.percentage).where(
                target_table.c.creature_id == creature.id,
                target_table.c.element_id == element.id,
            )
        ).first()
        if current is None:
            db.execute(
                target_table.insert().values(
                    creature_id=creature.id,
                    element_id=element.id,
                    percentage=percentage,
                )
            )
            changed = True
        elif current[0] != percentage:
            db.execute(
                update(target_table)
                .where(
                    target_table.c.creature_id == creature.id,
                    target_table.c.element_id == element.id,
                )
                .values(percentage=percentage)
            )
            changed = True

    return changed



def _resolve_local_strategy_transclusion(
    db: Session,
    reference: dict | None,
) -> str | None:
    """
    Resolve #lsth strictly from already-stored TibiaWiki KnowledgeDocuments.

    No provider request is permitted here. If the page or exact section cannot
    be resolved deterministically, return None and preserve canonical content.
    """
    if not isinstance(reference, dict):
        return None

    page = str(reference.get("page") or "").strip()
    section = str(reference.get("section") or "").strip()

    if not page or not section:
        return None

    wanted_page = normalize_search_text(page)

    documents = (
        db.query(KnowledgeDocument)
        .filter(
            KnowledgeDocument.provider_id == "tibiawiki"
        )
        .order_by(
            KnowledgeDocument.retrieved_at.desc()
        )
        .all()
    )

    for document in documents:
        raw = document.raw_json or {}
        parsed = raw.get("parse") or {}

        title = str(
            parsed.get("title") or ""
        ).strip()

        if (
            not title
            or normalize_search_text(title) != wanted_page
        ):
            continue

        node = parsed.get("wikitext") or {}

        if not isinstance(node, dict):
            continue

        wikitext = str(
            node.get("*") or ""
        )

        if not wikitext:
            continue

        section_raw = _extract_wiki_section(
            wikitext,
            section,
        )

        if section_raw is None:
            return None

        cleaned = _strip_strategy_section_markup(
            section_raw
        )

        return cleaned or None

    return None



def _bridge_creature(db: Session, entity: KnowledgeEntity, dto: CreatureKnowledgeDTO) -> tuple[Creature, bool]:
    creature = db.query(Creature).filter(Creature.knowledge_entity_id == entity.uuid).first()
    if creature is None:
        creature = (
            db.query(Creature)
            .filter(
                Creature.source_name == "tibiawiki",
                Creature.external_id == dto.external_id,
            )
            .first()
        )
    if creature is None:
        creature = db.query(Creature).filter(Creature.normalized_name == normalize_search_text(dto.canonical_name)).first()
    if creature is not None and creature.knowledge_entity_id not in (None, entity.uuid):
        raise CreatureIdentityConflictError()
    if creature is not None and bool(creature.is_boss) != dto.is_boss:
        raise CreatureIdentityConflictError()

    created = creature is None
    if creature is None:
        creature = Creature(
            knowledge_entity_id=entity.uuid,
            name=dto.canonical_name,
            normalized_name=normalize_search_text(dto.canonical_name),
            slug=dto.slug,
            external_id=dto.external_id,
            source_name="tibiawiki",
            hitpoints=dto.hitpoints,
            experience=dto.experience,
            is_boss=dto.is_boss,
            data_version=1,
            protected_fields=[],
        )
        db.add(creature)
        db.flush()

    protected = set(creature.protected_fields or [])
    canonical_changed = False

    # Two distinct partial contracts exist:
    #
    # 1. Global/opaque partial:
    #    is_partial=True but the provider does not identify missing fields.
    #    Existing canonical content must remain untouched.
    #
    # 2. Field-aware partial:
    #    missing_fields explicitly identifies what the provider could not
    #    supply. Fields present in dto.provided_fields remain authoritative.
    #
    # This lets a record missing only loot still repair behaviour/strategy,
    # while preserving the conservative identity-only behavior for opaque
    # partial documents.
    partial_missing_fields = set(
        dto.provider_metadata.get("missing_fields") or []
    )
    field_aware_partial = bool(partial_missing_fields)

    source_clear_fields = set(
        dto.provider_metadata.get("source_clear_fields") or []
    )
    source_blank_fields = set(
        dto.provider_metadata.get("source_blank_fields") or []
    )

    strategy_value = dto.strategy

    if strategy_value is None:
        strategy_value = _resolve_local_strategy_transclusion(
            db,
            dto.provider_metadata.get(
                "strategy_transclusion"
            ),
        )

    authoritative_fields = set(
        dto.provided_fields
    )

    if strategy_value is not None:
        authoritative_fields.add("strategy")

    def assign(
        field: str,
        value,
        *,
        provided: str | None = None,
        preserve_existing_on_partial: bool = True,
    ) -> None:
        nonlocal canonical_changed
        if field in protected or value in (None, "", []):
            return
        if (
            provided is not None
            and provided not in authoritative_fields
        ):
            return
        if (
            preserve_existing_on_partial
            and dto.is_partial
            and not created
            and getattr(creature, field) not in (None, "", [])
        ):
            # An opaque partial document is not trusted to replace canonical
            # content. A field-aware partial document may replace only fields
            # that it explicitly supplied; the provided_fields guard above
            # already rejects fields that are actually missing.
            if not field_aware_partial or provided is None:
                return
        if getattr(creature, field) != value:
            setattr(creature, field, value)
            canonical_changed = True

    if creature.knowledge_entity_id is None:
        creature.knowledge_entity_id = entity.uuid
        canonical_changed = True
    assign("name", dto.canonical_name)
    assign("normalized_name", normalize_search_text(dto.canonical_name))
    assign("slug", dto.slug)
    assign(
        "external_id",
        dto.external_id,
        preserve_existing_on_partial=False,
    )
    assign(
        "source_name",
        "tibiawiki",
        preserve_existing_on_partial=False,
    )
    assign("source_url", dto.source_reference, provided="source_reference")
    assign("article", dto.article, provided="article")
    assign("plural", dto.plural, provided="plural")
    assign("hitpoints", dto.hitpoints, provided="hitpoints")
    assign("experience", dto.experience, provided="experience")
    assign("armor", dto.armor, provided="armor")
    assign("speed", dto.speed, provided="speed")
    assign("max_damage", dto.max_damage, provided="max_damage")
    assign("summon_cost", dto.summon_cost, provided="summon_cost")
    assign("convince_cost", dto.convince_cost, provided="convince_cost")
    assign("difficulty", dto.difficulty, provided="difficulty")
    assign("occurrence", dto.occurrence, provided="occurrence")
    assign("is_boss", dto.is_boss, provided="is_boss")
    assign("description", dto.description, provided="description")
    assign("behavior", dto.behavior, provided="behavior")
    assign("strategy", strategy_value, provided="strategy")
    assign("notes", dto.notes, provided="notes")
    assign("bestiary_class", dto.bestiary_class, provided="bestiary_class")
    assign("bestiary_level", dto.bestiary_level, provided="bestiary_level")
    assign("charm_points", dto.charm_points, provided="charm_points")
    assign("classification", dto.classification, provided="classification")
    assign("creature_class", dto.race, provided="race")
    assign("primary_type", dto.primary_type, provided="primary_type")
    if not creature.image_locked:
        assign("image_url", dto.image_reference, provided="image_reference")
    assign("locations", list(dto.locations), provided="locations")
    assign("related_tasks", list(dto.task_references), provided="task_references")
    canonical_changed = (
        _apply_creature_damage_modifiers(
            db,
            creature,
            dto,
            protected,
        )
        or canonical_changed
    )

    # Explicit source-empty values are authoritative evidence, not merely an
    # omitted field. Opaque/global partial documents remain conservative.
    can_apply_explicit_clear = (
        not dto.is_partial
        or field_aware_partial
    )

    if can_apply_explicit_clear:
        for field in (
            "behavior",
            "strategy",
            "description",
            "notes",
            "locations",
        ):
            if field in protected:
                continue

            empty_value = (
                []
                if field == "locations"
                else None
            )

            # Explicit semantic-empty provider evidence is authoritative.
            if field in source_clear_fields:
                if getattr(creature, field) != empty_value:
                    setattr(
                        creature,
                        field,
                        empty_value,
                    )
                    canonical_changed = True
                continue

            # A merely blank source field is weaker evidence. It may remove
            # only an existing canonical semantic placeholder, never useful
            # canonical prose.
            if field not in source_blank_fields:
                continue

            current_value = getattr(
                creature,
                field,
            )

            if field == "locations":
                values = list(
                    current_value or []
                )

                if (
                    values
                    and all(
                        _is_semantic_empty_text(value)
                        for value in values
                    )
                ):
                    creature.locations = []
                    canonical_changed = True
            elif _is_semantic_empty_text(
                current_value
            ):
                if current_value is not None:
                    setattr(
                        creature,
                        field,
                        None,
                    )
                    canonical_changed = True

        # Fingerprint of the historical parser bug:
        #
        # old parser:
        #     behavior = strategy or behaviour
        #
        # If current source has no usable behavior and canonical behavior is
        # exactly the newly-resolved strategy, that canonical behavior was
        # demonstrably stored in the wrong semantic field.
        if (
            "behavior" not in protected
            and dto.behavior is None
            and strategy_value is not None
            and creature.behavior == strategy_value
        ):
            creature.behavior = None
            canonical_changed = True

    # Historical imports represented provider unknown values ("?", blank)
    # as integer zero. Clear only that known legacy sentinel when the current
    # source explicitly says the field is unknown. Legitimate provider zero
    # values remain untouched.
    source_unknown_fields = set(
        dto.provider_metadata.get("source_unknown_fields") or []
    )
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
            canonical_changed = True

    data_sources = list(creature.data_sources or [])
    if "tibiawiki" not in data_sources:
        data_sources.append("tibiawiki")
        creature.data_sources = data_sources
        canonical_changed = True
    creature.missing_fields = list(dto.provider_metadata.get("missing_fields") or [])

    if dto.loot and "loot" not in protected:
        from app.services.loot_occurrence_matching import (
            match_loot_occurrences,
        )

        loot_items = list(dto.loot)

        def knowledge_loot_matches(loot, item) -> bool:
            for field, value in (
                ("item_name", item.item_name),
                ("external_id", item.external_id),
                ("rarity", item.rarity),
                ("percentage", item.percentage),
                ("min_amount", item.min_amount),
                ("max_amount", item.max_amount),
                ("item_image_url", item.image_reference),
                ("source_url", item.source_reference),
            ):
                if (
                    value not in (None, "")
                    and getattr(loot, field) != value
                ):
                    return False
            return True

        matches = match_loot_occurrences(
            existing_rows=list(creature.loot_items),
            incoming_rows=loot_items,
            existing_key=lambda loot: (
                loot.normalized_name
                or normalize_search_text(loot.item_name)
            ),
            incoming_key=lambda item: normalize_search_text(
                item.item_name
            ),
            exact_match=knowledge_loot_matches,
        )

        for item, loot in matches:
            normalized = normalize_search_text(item.item_name)

            if loot is None:
                loot = Loot(
                    creature_id=creature.id,
                    item_name=item.item_name,
                    normalized_name=normalized,
                )
                db.add(loot)
                canonical_changed = True

            for field, value in (
                ("item_name", item.item_name),
                ("external_id", item.external_id),
                ("rarity", item.rarity),
                ("percentage", item.percentage),
                ("min_amount", item.min_amount),
                ("max_amount", item.max_amount),
                ("item_image_url", item.image_reference),
                ("source_url", item.source_reference),
            ):
                if (
                    value not in (None, "")
                    and getattr(loot, field) != value
                ):
                    setattr(loot, field, value)
                    canonical_changed = True

    if not created and canonical_changed:
        creature.data_version = max(1, creature.data_version or 1) + 1
    creature.last_synced_at = datetime.now(UTC)
    EntityMetadataService.update_sync_timestamp(
        db,
        entity_type="creature",
        entity_key=creature.normalized_name,
        display_name=creature.name,
        entity_id=creature.id,
    )
    db.flush()
    return creature, created or canonical_changed


class CreatureKnowledgeNormalizationService:
    @staticmethod
    def apply_damage_modifiers(
        db: Session,
        result: KnowledgeNormalizationResult,
    ) -> CreatureNormalizationApplied:
        if result.provider_code != "tibiawiki" or not result.external_id or result.canonical_data is None:
            raise InvalidNormalizationContractError()

        entity, mapping = _mapped_entity(
            db,
            provider_code=result.provider_code,
            external_id=result.external_id,
        )
        if entity is None or mapping is None or entity.entity_type != "creature":
            raise CreatureIdentityConflictError()

        creature = (
            db.query(Creature)
            .filter(
                Creature.knowledge_entity_id == entity.uuid,
                Creature.source_name == result.provider_code,
                Creature.external_id == result.external_id,
            )
            .one_or_none()
        )
        if creature is None:
            raise CreatureIdentityConflictError()

        dto = CreatureKnowledgeDTO.from_canonical_data(result.canonical_data)
        if dto.external_id != result.external_id:
            raise CreatureIdentityConflictError()

        protected = set(creature.protected_fields or [])
        changed = _apply_creature_damage_modifiers(db, creature, dto, protected)
        metadata = mapping.provider_metadata if isinstance(mapping.provider_metadata, dict) else {}
        states = dto.provider_metadata.get("damage_modifier_states")
        metadata_changed = False
        if isinstance(states, dict):
            updated_metadata = dict(metadata)
            updated_metadata["damage_modifier_states"] = dict(states)
            if updated_metadata != metadata:
                mapping.provider_metadata = updated_metadata
                metadata_changed = True

        if changed:
            creature.data_version = max(1, creature.data_version or 1) + 1
            emit_event(
                db,
                KnowledgeEventType.ENTITY_UPDATED,
                entity_uuid=entity.uuid,
                payload={"source": "tibiawiki_creature_damage_modifier_normalization"},
            )

        return CreatureNormalizationApplied(
            "updated" if changed or metadata_changed else "unchanged",
            entity.uuid,
            0,
            0,
            {},
        )

    @staticmethod
    def apply(db: Session, result: KnowledgeNormalizationResult) -> CreatureNormalizationApplied:
        if result.canonical_data is None:
            raise InvalidNormalizationContractError()
        dto = CreatureKnowledgeDTO.from_canonical_data(result.canonical_data)
        entity, created = _resolve_or_create_entity(db, result, dto)
        _ensure_mapping(
            db,
            provider_code=result.provider_code or "",
            external_id=result.external_id or "",
            entity=entity,
            metadata=dto.provider_metadata,
        )
        entity_changed, aliases_created, warnings = _update_entity(db, entity, result)
        _creature, creature_changed = _bridge_creature(db, entity, dto)
        _relationships_created, unresolved = link_creature_loot(
            db,
            creature_entity_uuid=entity.uuid,
            creature_name=dto.canonical_name,
            loot_references=dto.loot,
            provider_id=result.provider_code or "tibiawiki",
            source_document_id=f"creature:{dto.external_id}",
        )
        warnings += unresolved
        hunt_zone_metrics = None
        if "locations" in dto.provided_fields:
            from app.knowledge.services.hunt_zone_relationships import (
                normalize_creature_hunt_zone_relationships,
            )

            hunt_zone_metrics = normalize_creature_hunt_zone_relationships(
                db,
                creature_entity_uuid=entity.uuid,
                creature_name=dto.canonical_name,
                locations=dto.locations,
                provider_id=result.provider_code or "tibiawiki",
                source_document_id=f"creature:{dto.external_id}",
            )
            warnings += hunt_zone_metrics.unresolved + hunt_zone_metrics.ambiguous
        changed = entity_changed or creature_changed
        if changed and not created:
            emit_event(
                db,
                KnowledgeEventType.ENTITY_UPDATED,
                entity_uuid=entity.uuid,
                payload={"source": "tibiawiki_creature_normalization"},
            )
        return CreatureNormalizationApplied(
            "created" if created else "updated" if changed else "unchanged",
            entity.uuid,
            aliases_created,
            warnings,
            {
                "hunt_zone_source_references": hunt_zone_metrics.source_references if hunt_zone_metrics else 0,
                "hunt_zone_relationships_created": hunt_zone_metrics.relationships_created if hunt_zone_metrics else 0,
                "hunt_zone_relationships_resolved": hunt_zone_metrics.resolved if hunt_zone_metrics else 0,
                "hunt_zone_relationships_unresolved": hunt_zone_metrics.unresolved if hunt_zone_metrics else 0,
                "hunt_zone_relationships_ambiguous": hunt_zone_metrics.ambiguous if hunt_zone_metrics else 0,
                "hunt_zone_relationships_retired": hunt_zone_metrics.relationships_retired if hunt_zone_metrics else 0,
                "hunt_zone_bridges_recovered": hunt_zone_metrics.bridges_recovered if hunt_zone_metrics else 0,
            },
        )
