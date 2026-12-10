import asyncio
import json

import pytest
from fastapi.encoders import jsonable_encoder

from app.models import Creature, HuntZone, SpawnLocation
from app.schemas import Vocation
from app.services.recommendation_engine import RecommendationEngine
from app.api.v1.recommendations import get_solo_recommendations


@pytest.mark.parametrize("goal", ["balanced", "exp", "profit"])
def test_recommendations_with_incomplete_zone(db, goal):
    known = HuntZone(
        name="Known Zone",
        slug="known-zone",
        min_level=100,
        max_level=200,
        recommended_level=150,
        knights_recommended=True,
    )

    unknown = HuntZone(
        name="Unknown Zone",
        slug="unknown-zone",
        min_level=0,
        max_level=None,
        recommended_level=None,
    )

    unknown.creature_spawns.append(
        SpawnLocation(
            creature=Creature(
                name="Unknown Creature",
                hitpoints=None,
                experience=None,
                is_boss=False,
            )
        )
    )

    db.add_all([known, unknown])
    db.flush()

    engine = RecommendationEngine(db)

    profile = engine.recommendation_profile(unknown, 150)
    assert profile["minimum_level"] is None

    result = asyncio.run(
        get_solo_recommendations(
            vocation=Vocation("knight"),
            level=150,
            goal=goal,
            limit=12,
            skip=0,
            zone=None,
            db=db,
        )
    )

    json.dumps(jsonable_encoder(result), allow_nan=False)

    rows = {
        row["zone_slug"]: row
        for row in result["recommendations"]
    }

    assert "known-zone" in rows
    assert "unknown-zone" in rows

    assert "Suitable for your level" in rows["known-zone"]["reasons"]
    assert "Suitable for your level" not in rows["unknown-zone"]["reasons"]
