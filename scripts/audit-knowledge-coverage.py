#!/usr/bin/env python3
"""Emit a read-only, provenance-aware Knowledge coverage snapshot."""
from __future__ import annotations

import argparse
import json
import hashlib
import sys
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, inspect, text

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app.core.config import settings  # noqa: E402
from app.services.media_asset_service import validate_raster_image  # noqa: E402
from app.services.media_path_service import resolve_media_local_path  # noqa: E402


BRIDGES: dict[str, tuple[str, tuple[str, ...]]] = {
    "creature": (
        "creatures",
        (
            "hitpoints", "experience", "armor", "speed", "max_damage",
            "summon_cost", "convince_cost", "difficulty", "occurrence",
            "loot_value", "description", "behavior", "strategy", "notes",
            "bestiary_class", "bestiary_level", "charm_points",
            "classification", "creature_class", "primary_type", "related_tasks",
            "locations", "image_url",
        ),
    ),
    "item": (
        "tibiawiki_items",
        (
            "item_id", "description", "notes", "type", "item_class", "category",
            "weight", "value", "attack", "defense", "armor", "range",
            "imbuement_slots", "slots", "attributes", "resistances", "bonuses",
            "level_required", "vocation_required", "vocation_requirements",
            "tradeable", "stackable", "buy_from", "sell_to", "rewards_from",
            "required_for", "image_url",
        ),
    ),
    "quest": (
        "tibiawiki_quests",
        (
            "description", "summary", "group_name", "parent_page", "is_group",
            "quest_type", "category", "difficulty", "min_level", "max_level",
            "experience_reward", "treasure", "requirements", "rewards",
            "starting_npcs", "related_npcs", "required_items", "required_quests",
            "locations", "access_unlocks", "image_url",
        ),
    ),
    "npc": (
        "tibiawiki_npcs",
        (
            "name", "title", "occupation", "sex", "location_name", "description",
            "buys", "sells", "destinations", "related_quests", "image_url",
        ),
    ),
    "location": (
        "tibiawiki_locations",
        (
            "location_kind", "region", "parent_location", "description",
            "premium_required", "minimum_level", "maximum_level", "npcs",
            "creatures", "quests", "sublocations", "access_notes", "image_url",
        ),
    ),
    "hunt_zone": (
        "hunt_zones",
        (
            "name", "city", "region", "source_provider", "external_id",
            "min_level", "max_level", "recommended_level",
            "recommended_vocations", "recommended_party_size", "exp_rating",
            "profit_rating", "danger_rating", "knights_recommended",
            "paladins_recommended", "sorcerers_recommended",
            "druids_recommended", "monks_recommended", "size", "difficulty",
            "avg_exp_hour", "avg_profit_hour",
            "requires_quest", "requires_premium",
            "description", "tips", "location_x", "location_y", "location_z",
            "map_x", "map_y", "map_z", "map_bounds", "map_image_url",
        ),
    ),
}

RELATION_TABLES = (
    "knowledge_relationships",
    "knowledge_creature_item_drops",
    "knowledge_quest_relations",
    "spatial_entity_location_links",
)


def _rows(connection, statement: str, **params: Any) -> list[dict[str, Any]]:
    return [dict(row._mapping) for row in connection.execute(text(statement), params)]


def _field_coverage(
    connection,
    inspector,
    table: str,
    columns: tuple[str, ...],
    *,
    entity_type: str | None = None,
) -> dict[str, dict[str, Any]]:
    available = {column["name"] for column in inspector.get_columns(table)}
    result: dict[str, dict[str, Any]] = {}
    for column in columns:
        if column not in available:
            result[column] = {"available": False}
            continue
        quoted = f'"{column}"'
        row = connection.execute(
            text(
                f'SELECT count(*) AS total, '
                f'count(*) FILTER (WHERE b.{quoted} IS NOT NULL) AS present, '
                f'count(*) FILTER (WHERE b.{quoted} IS NOT NULL '
                f"AND NULLIF(BTRIM(b.{quoted}::text), '') IS NOT NULL "
                f"AND b.{quoted}::text NOT IN ('[]','{{}}','null')) AS non_empty "
                f'FROM "{table}" b LEFT JOIN knowledge_entities e '
                f'ON e.uuid=b.knowledge_entity_id '
                f'WHERE (:entity_type IS NULL OR '
                f'(e.entity_type=:entity_type AND e.status=\'active\' '
                f'AND e.visibility=\'public\'))'
            ),
            {"entity_type": entity_type},
        ).one()
        total, present, non_empty = int(row.total), int(row.present), int(row.non_empty)
        result[column] = {
            "available": True,
            "non_null": present,
            "non_empty": non_empty,
            "null": total - present,
            "percent_non_empty": round(100 * non_empty / total, 2) if total else None,
        }
    return result


def build_report(connection, *, legacy_media_backend_root: Path) -> dict[str, Any]:
    inspector = inspect(connection)
    tables = set(inspector.get_table_names(schema="public"))
    identity = _rows(
        connection,
        "SELECT current_database() AS database, current_user AS role, "
        "inet_server_addr()::text AS server_address, "
        "current_setting('server_version') AS server_version, "
        "now() AS generated_at",
    )[0]
    identity["server_address"] = identity["server_address"] or "local-socket"

    report: dict[str, Any] = {
        "report_version": 1,
        "read_only": True,
        "database": identity,
        "providers": [],
        "entities": [],
        "documents": [],
        "mappings": [],
        "jobs": [],
        "relationships": [],
        "bridges": {},
        "media": {},
        "spatial": {},
        "world_map": {},
    }

    if "knowledge_providers" in tables:
        report["providers"] = _rows(
            connection,
            "SELECT provider_id, provider_name, enabled, version, health, rate_limit, "
            "supports_entities, provider_roles, observation_capabilities, "
            "spatial_capabilities, supports_media, supports_search, last_sync_at, "
            "last_attempted_at, last_success_at, last_failure_at, "
            "consecutive_failures, cooldown_until "
            "FROM knowledge_providers ORDER BY provider_id",
        )
    if "knowledge_entities" in tables:
        report["entities"] = _rows(
            connection,
            "SELECT entity_type, status, visibility, count(*) AS count "
            "FROM knowledge_entities GROUP BY entity_type,status,visibility "
            "ORDER BY entity_type,status,visibility",
        )
    if "knowledge_documents" in tables:
        report["documents"] = _rows(
            connection,
            "SELECT provider_id, split_part(provider_document_id, ':', 1) AS document_kind, "
            "count(*) AS stored_versions, count(DISTINCT provider_document_id) AS unique_documents, "
            "count(*) FILTER (WHERE entity_uuid IS NULL) AS unlinked_documents, "
            "min(retrieved_at) AS first_retrieved_at, max(retrieved_at) AS latest_retrieved_at "
            "FROM knowledge_documents GROUP BY provider_id,document_kind "
            "ORDER BY provider_id,document_kind",
        )
    if "knowledge_external_mappings" in tables:
        report["mappings"] = _rows(
            connection,
            "SELECT entity_type_id,provider_id,count(*) AS mappings, "
            "count(DISTINCT external_id) AS unique_external_ids "
            "FROM knowledge_external_mappings GROUP BY entity_type_id,provider_id "
            "ORDER BY entity_type_id,provider_id",
        )
    if "knowledge_jobs" in tables:
        report["jobs"] = _rows(
            connection,
            "SELECT provider_id,coalesce(entity_type_id,'unscoped') AS entity_type, "
            "job_type,state,count(*) AS jobs, "
            "count(DISTINCT idempotency_key) AS unique_idempotency_keys, "
            "count(DISTINCT correlation_id) AS correlations, "
            "count(DISTINCT coalesce(payload->>'external_id',scope->>'external_id')) "
            "FILTER (WHERE coalesce(payload->>'external_id',scope->>'external_id') IS NOT NULL) "
            "AS unique_scoped_external_ids, min(created_at) AS first_created_at, "
            "max(created_at) AS latest_created_at, max(completed_at) AS latest_completed_at, "
            "max(updated_at) AS latest_updated_at "
            "FROM knowledge_jobs GROUP BY provider_id,entity_type,job_type,state "
            "ORDER BY provider_id,entity_type,job_type,state",
        )
    if "knowledge_job_attempts" in tables:
        report["job_attempts"] = _rows(
            connection,
            "SELECT outcome,retryable,count(*) AS attempts,max(created_at) AS latest_created_at "
            "FROM knowledge_job_attempts GROUP BY outcome,retryable ORDER BY outcome,retryable",
        )
    if "knowledge_worker_heartbeats" in tables:
        report["workers"] = _rows(
            connection,
            "SELECT worker_type,state,count(*) AS workers,max(last_seen_at) AS latest_heartbeat "
            "FROM knowledge_worker_heartbeats GROUP BY worker_type,state "
            "ORDER BY worker_type,state",
        )
    if "sync_jobs" in tables:
        report["legacy_sync_jobs"] = _rows(
            connection,
            "SELECT job_type,status,count(*) AS jobs,max(updated_at) AS latest_updated_at "
            "FROM sync_jobs GROUP BY job_type,status ORDER BY job_type,status",
        )
    if "api_syncs" in tables:
        report["api_sync_logs"] = _rows(
            connection,
            "SELECT api_name,status,count(*) AS logs,max(completed_at) AS latest_completed_at "
            "FROM api_syncs GROUP BY api_name,status ORDER BY api_name,status",
        )
    if "knowledge_entity_aliases" in tables:
        report["aliases"] = _rows(
            connection,
            "SELECT entity_type,count(*) AS aliases,count(DISTINCT entity_uuid) AS entities "
            "FROM knowledge_entity_aliases GROUP BY entity_type ORDER BY entity_type",
        )
    for table in RELATION_TABLES:
        if table not in tables:
            continue
        columns = {column["name"] for column in inspector.get_columns(table)}
        group_columns = [
            column for column in (
            "relationship_type_code", "relation_type", "resolution_state",
            "resolution_status", "verification_state", "confidence",
            "manual_override", "is_current",
            ) if column in columns
        ]
        if not group_columns:
            continue
        selected = ",".join(f'"{column}"' for column in group_columns)
        report["relationships"].extend(
            {"table": table, **row}
            for row in _rows(
                connection,
                f"SELECT {selected},count(*) AS count FROM \"{table}\" "
                f"GROUP BY {selected} ORDER BY {selected}",
            )
        )

    for entity_type, (table, fields) in BRIDGES.items():
        if table not in tables:
            report["bridges"][entity_type] = {"available": False}
            continue
        columns = {column["name"] for column in inspector.get_columns(table)}
        entity_column = "knowledge_entity_id" if "knowledge_entity_id" in columns else None
        media_column = next(
            (column for column in ("image_asset_id", "map_asset_id") if column in columns),
            None,
        )
        linked_clause = (
            f'count(*) FILTER (WHERE b."{entity_column}" IS NOT NULL) AS canonical_linked, '
            if entity_column else "0 AS canonical_linked, "
        )
        base = _rows(
            connection,
            f'SELECT count(*) AS rows, '
            f'{linked_clause}'
            f'count(*) FILTER (WHERE e.status = \'active\' AND e.visibility = \'public\') '
            f'AS canonical_active_public'
            + (
                f',count(*) FILTER (WHERE "{media_column}" IS NOT NULL) AS media_asset_linked'
                if media_column else ""
            )
            + f' FROM "{table}" b LEFT JOIN knowledge_entities e '
            + (f'ON e.uuid=b."{entity_column}"' if entity_column else "ON false"),
        )[0]
        base["available"] = True
        base["table"] = table
        base["semantic_field_presence"] = {
            "all_bridge_rows": _field_coverage(connection, inspector, table, fields),
            "canonical_active_public": _field_coverage(
                connection, inspector, table, fields, entity_type=entity_type
            ),
        }
        report["bridges"][entity_type] = base

    if "creatures" in tables:
        report["bridges"]["creature"]["boss_hidden_split"] = _rows(
            connection,
            "SELECT is_boss,is_hidden,count(*) AS rows, "
            "count(*) FILTER (WHERE knowledge_entity_id IS NOT NULL) AS canonical_linked "
            "FROM creatures GROUP BY is_boss,is_hidden ORDER BY is_boss,is_hidden",
        )
        for relation_table, relation_column, key in (
            ("creature_resistances", "creature_id", "creatures_with_resistances"),
            ("creature_weaknesses", "creature_id", "creatures_with_weaknesses"),
            ("loot", "creature_id", "creatures_with_loot_rows"),
            ("spawn_locations", "creature_id", "creatures_with_spawn_rows"),
        ):
            if relation_table in tables:
                report["bridges"]["creature"][key] = _rows(
                    connection,
                    f'SELECT count(DISTINCT "{relation_column}") AS count '
                    f'FROM "{relation_table}"',
                )[0]["count"]

    if "media_assets" in tables:
        media_rows = _rows(
            connection,
            "SELECT asset_key,status,local_path,size_bytes,sha256_hash,content_type "
            "FROM media_assets",
        )
        by_status: dict[str, int] = {}
        by_key_prefix: dict[str, int] = {}
        status_by_prefix: dict[str, dict[str, int]] = {}
        unresolvable_paths = 0
        missing_cached_files = 0
        size_mismatches = 0
        hash_mismatches = 0
        invalid_rasters = 0
        for row in media_rows:
            status = row["status"] or "unknown"
            by_status[status] = by_status.get(status, 0) + 1
            prefix = (row["asset_key"] or "unknown").split(":", 1)[0]
            by_key_prefix[prefix] = by_key_prefix.get(prefix, 0) + 1
            status_by_prefix.setdefault(prefix, {})
            status_by_prefix[prefix][status] = status_by_prefix[prefix].get(status, 0) + 1
            if status == "cached":
                path = resolve_media_local_path(
                    row["local_path"],
                    legacy_backend_root=legacy_media_backend_root,
                )
                if path is None:
                    unresolvable_paths += 1
                elif not path.is_file():
                    missing_cached_files += 1
                else:
                    content = path.read_bytes()
                    size = len(content)
                    if row["size_bytes"] is not None and size != row["size_bytes"]:
                        size_mismatches += 1
                    if row["sha256_hash"] and hashlib.sha256(content).hexdigest() != row["sha256_hash"]:
                        hash_mismatches += 1
                    try:
                        validate_raster_image(content, row["content_type"])
                    except ValueError:
                        invalid_rasters += 1
        report["media"] = {
            "asset_rows": len(media_rows),
            "status_counts": by_status,
            "asset_key_prefix_counts": by_key_prefix,
            "status_by_asset_key_prefix": status_by_prefix,
            "cached_paths_unresolvable": unresolvable_paths,
            "cached_files_missing": missing_cached_files,
            "cached_size_mismatches": size_mismatches,
            "sha256_mismatches": hash_mismatches,
            "invalid_rasters": invalid_rasters,
        }
    if "cached_resources" in tables:
        report["media"]["legacy_cached_resources"] = _rows(
            connection,
            "SELECT resource_type,status,count(*) AS count "
            "FROM cached_resources GROUP BY resource_type,status "
            "ORDER BY resource_type,status",
        )

    for table, fields in (
        ("spatial_map_points", ("verification_state", "confidence", "is_current")),
        ("spatial_map_regions", ("verification_state", "confidence", "is_current")),
        ("spatial_entity_location_links", ("verification_state", "confidence", "is_current")),
    ):
        if table in tables:
            columns = {column["name"] for column in inspector.get_columns(table)}
            group = [column for column in fields if column in columns]
            select = ",".join(f'"{column}"' for column in group)
            report["spatial"][table] = _rows(
                connection,
                f'SELECT {select},count(*) AS count FROM "{table}" '
                f'GROUP BY {select} ORDER BY {select}',
            )
    if "spatial_map_points" in tables:
        report["spatial"]["point_coordinates"] = _rows(
            connection,
            "SELECT count(*) AS rows, "
            "count(*) FILTER (WHERE tibia_x IS NOT NULL AND tibia_y IS NOT NULL "
            "AND tibia_z IS NOT NULL) AS complete_xyz, "
            "count(*) FILTER (WHERE (tibia_x IS NOT NULL OR tibia_y IS NOT NULL "
            "OR tibia_z IS NOT NULL) AND NOT (tibia_x IS NOT NULL AND tibia_y IS NOT NULL "
            "AND tibia_z IS NOT NULL)) AS partial_xyz "
            "FROM spatial_map_points",
        )[0]
    if "world_map_datasets" in tables:
        report["world_map"]["datasets"] = _rows(
            connection,
            "SELECT provider,upstream_commit,is_current,imported_at,license_name "
            "FROM world_map_datasets ORDER BY imported_at DESC",
        )
    for table in ("world_map_floors", "world_map_markers"):
        if table in tables:
            report["world_map"][table] = _rows(
                connection,
                f'SELECT count(*) AS rows FROM "{table}"',
            )[0]["rows"]
    if "world_map_markers" in tables:
        report["world_map"]["marker_resolution"] = _rows(
            connection,
            "SELECT resolution_state,count(*) AS count FROM world_map_markers "
            "GROUP BY resolution_state ORDER BY resolution_state",
        )
    if "spatial_routes" in tables:
        report["spatial"]["routes"] = _rows(
            connection,
            "SELECT count(*) AS routes, "
            "count(*) FILTER (WHERE is_current) AS current_routes "
            "FROM spatial_routes",
        )[0]
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--legacy-media-backend-root",
        type=Path,
        default=PROJECT_ROOT / "backend",
        help="Backend root used to resolve historical backend/storage/media paths.",
    )
    args = parser.parse_args()
    legacy_media_backend_root = args.legacy_media_backend_root.resolve()
    if not legacy_media_backend_root.is_dir():
        print("Refusing media audit: legacy media backend root must be a directory.", file=sys.stderr)
        return 2
    url = settings.database_url
    if (
        url.get_backend_name() != "postgresql"
        or (url.host or "localhost") not in {"127.0.0.1", "localhost", "::1"}
        or settings.database_name != "tibiahub"
    ):
        print(
            "Refusing coverage query: expected local PostgreSQL database tibiahub.",
            file=sys.stderr,
        )
        return 2
    engine = create_engine(url, pool_pre_ping=True)
    try:
        with engine.connect() as connection:
            with connection.begin():
                connection.exec_driver_sql("SET TRANSACTION READ ONLY")
                report = build_report(
                    connection,
                    legacy_media_backend_root=legacy_media_backend_root,
                )
            print(json.dumps(report, indent=2, sort_keys=True, default=str))
    finally:
        engine.dispose()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
