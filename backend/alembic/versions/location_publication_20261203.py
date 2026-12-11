"""Gate identity-only Locations from public projections."""

from alembic import op


revision = "location_publication_20261203"
down_revision = "creature_semantics_20260912"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        INSERT INTO knowledge_relationship_types (
            code, display_translation_key, inverse_code,
            source_entity_types, target_entity_types, directional, "symmetric"
        ) VALUES (
            'nearby', 'knowledgeGraph.relationships.nearby', 'nearby',
            '["location","area","town"]'::jsonb,
            '["location","area","town"]'::jsonb, false, true
        )
        ON CONFLICT (code) DO UPDATE SET
            display_translation_key = EXCLUDED.display_translation_key,
            inverse_code = EXCLUDED.inverse_code,
            source_entity_types = EXCLUDED.source_entity_types,
            target_entity_types = EXCLUDED.target_entity_types,
            directional = false,
            "symmetric" = true,
            active = true,
            updated_at = now()
    """)
    op.execute("""
        UPDATE tibiawiki_locations AS location
        SET provider_metadata = coalesce(location.provider_metadata, '{}'::jsonb)
            || jsonb_build_object(
                'publication_state', 'incomplete',
                'publication_contract_version', 1,
                'normalization_state', 'partial',
                'incomplete_reason', 'identity_only',
                'identity_visibility_migrated', true,
                'previous_entity_visibility', entity.visibility,
                'previous_entity_search_weight', entity.search_weight
            ),
            data_version = location.data_version + 1,
            updated_at = now()
        FROM knowledge_entities AS entity
        WHERE entity.uuid = location.knowledge_entity_id
          AND entity.entity_type = 'location'
          AND entity.source_priority = 80
          AND entity.visibility = 'public'
          AND location.source_name = 'tibiawiki_reference'
          AND location.provider_metadata->>'reference_only' = 'true'
          AND location.supplied_fields = '["canonical_name","slug"]'::jsonb
    """)
    op.execute("""
        UPDATE knowledge_entities AS entity
        SET visibility = 'internal', search_weight = 0, updated_at = now()
        FROM tibiawiki_locations AS location
        WHERE entity.uuid = location.knowledge_entity_id
          AND location.provider_metadata->>'identity_visibility_migrated' = 'true'
    """)


def downgrade() -> None:
    op.execute("""
        UPDATE knowledge_entities AS entity
        SET visibility = coalesce(location.provider_metadata->>'previous_entity_visibility', 'public'),
            search_weight = coalesce(
                (location.provider_metadata->>'previous_entity_search_weight')::double precision, 1
            ),
            updated_at = now()
        FROM tibiawiki_locations AS location
        WHERE entity.uuid = location.knowledge_entity_id
          AND location.provider_metadata->>'identity_visibility_migrated' = 'true'
          AND entity.visibility = 'internal'
    """)
    op.execute("""
        UPDATE tibiawiki_locations
        SET provider_metadata = provider_metadata
            - 'publication_state'
            - 'publication_contract_version'
            - 'normalization_state'
            - 'incomplete_reason'
            - 'identity_visibility_migrated'
            - 'previous_entity_visibility'
            - 'previous_entity_search_weight',
            updated_at = now()
        WHERE provider_metadata->>'identity_visibility_migrated' = 'true'
    """)
    op.execute("""
        DELETE FROM knowledge_relationships
        WHERE relationship_type_code = 'nearby' AND manual_override = false
    """)
    op.execute("""
        DELETE FROM knowledge_relationship_types WHERE code = 'nearby'
    """)
