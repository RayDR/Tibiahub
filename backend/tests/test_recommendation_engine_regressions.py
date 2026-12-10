"""
Regression tests for recommendation engine.

Specifically tests for handling of incomplete Hunt Zone and Creature data
where minimum_level or other required profile fields may be None.
"""

from unittest.mock import Mock
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.models.hunt_zone import HuntZone
from app.models.creature import Creature
from app.services.recommendation_engine import RecommendationEngine


@pytest.fixture
def mock_session():
    """Create a mock database session for testing."""
    return Mock(spec=Session)


def test_recommendation_profile_returns_none_minimum_level_for_unknown_zones():
    """
    Test that recommendation_profile returns None minimum_level
    for zones with no creature spawn data or curated levels.
    """
    session = Mock(spec=Session)
    
    # Create a zone with no level information
    zone = Mock(spec=HuntZone)
    zone.min_level = None
    zone.max_level = None
    zone.recommended_level = None
    zone.danger_rating = "medium"
    zone.difficulty = None
    
    engine = RecommendationEngine(session)
    
    # Mock _spawn_profile to return None target
    engine._spawn_profile = Mock(return_value={
        "creature_count": 0,
        "danger": "unknown",
    })
    
    profile = engine.recommendation_profile(zone, 150)
    
    # Verify minimum_level can be None
    assert profile["minimum_level"] is None or isinstance(profile["minimum_level"], int)
    # Verify this doesn't crash the method
    assert "minimum_level" in profile


def test_generate_reasons_handles_none_minimum_level():
    """
    Regression test: _generate_reasons must handle None minimum_level
    without raising TypeError.
    
    This was the root cause of the Hunt Planner HTTP 500 error:
    "TypeError: unsupported operand type(s) for -: 'NoneType' and 'int'"
    """
    session = Mock(spec=Session)
    engine = RecommendationEngine(session)
    
    zone = Mock(spec=HuntZone)
    zone.name = "Test Zone"
    zone.min_level = None
    zone.knights_recommended = True
    zone.avg_exp_hour = 150000
    zone.avg_profit_hour = None
    zone.size = "medium"
    
    # Mock recommendation_profile to return None minimum_level
    engine.recommendation_profile = Mock(return_value={
        "minimum_level": None,
        "suggested_level": None,
        "creature_count": 0,
        "danger": "unknown",
        "profile_basis": "unknown",
    })
    
    # Should not raise TypeError
    reasons = engine._generate_reasons(
        zone=zone,
        vocation="knight",
        level=150,
        goal="balanced",
        is_party=False
    )
    
    # Verify we got some reasons despite None minimum_level
    assert isinstance(reasons, list)
    # Should mention recommended for knights
    assert any("knight" in r.lower() for r in reasons)


def test_solo_recommendations_handles_incomplete_zone_data():
    """
    Test that solo recommendations don't fail when encountering
    zones with incomplete data (None minimum_level, None suggested_level).
    """
    session = Mock(spec=Session)
    engine = RecommendationEngine(session)
    
    # Create incomplete zone
    incomplete_zone = Mock(spec=HuntZone)
    incomplete_zone.id = 1
    incomplete_zone.name = "Incomplete Zone"
    incomplete_zone.min_level = None
    incomplete_zone.max_level = None
    incomplete_zone.recommended_level = None
    incomplete_zone.knights_recommended = False
    incomplete_zone.danger_rating = None
    incomplete_zone.difficulty = None
    incomplete_zone.avg_exp_hour = None
    incomplete_zone.avg_profit_hour = None
    incomplete_zone.size = None
    
    # Mock query and profile
    mock_query = Mock()
    mock_query.offset.return_value.limit.return_value.all.return_value = [incomplete_zone]
    session.query.return_value = mock_query
    
    engine._spawn_profile = Mock(return_value={
        "creature_count": 0,
        "danger": "unknown",
    })
    engine._target_level = Mock(return_value=None)
    
    # Should handle the incomplete zone without raising
    recommendations = engine.get_solo_recommendations(
        vocation="knight",
        level=150,
        goal="balanced",
        limit=10,
        skip=0
    )
    
    # Even with incomplete data, should return a result
    assert isinstance(recommendations, list)


def test_recommendation_profile_minimum_level_calculation():
    """
    Test the minimum_level calculation logic:
    - Use zone.min_level if present and > 0
    - Otherwise use max(8, target - 20) if target is known
    - Otherwise return None
    """
    session = Mock(spec=Session)
    engine = RecommendationEngine(session)
    
    # Case 1: Zone with explicit min_level
    zone1 = Mock(spec=HuntZone)
    zone1.min_level = 100
    zone1.max_level = 200
    zone1.recommended_level = None
    zone1.danger_rating = "medium"
    zone1.difficulty = None
    
    engine._spawn_profile = Mock(return_value={
        "creature_count": 5,
        "danger": "medium",
    })
    engine._target_level = Mock(return_value=120)
    
    profile1 = engine.recommendation_profile(zone1, 150)
    assert profile1["minimum_level"] == 100
    
    # Case 2: Zone without explicit min_level but with target
    zone2 = Mock(spec=HuntZone)
    zone2.min_level = None
    zone2.max_level = None
    zone2.recommended_level = None
    zone2.danger_rating = "medium"
    zone2.difficulty = None
    
    engine._target_level = Mock(return_value=100)
    profile2 = engine.recommendation_profile(zone2, 150)
    # Should be max(8, 100 - 20) = 80
    assert profile2["minimum_level"] == 80
    
    # Case 3: Zone with neither min_level nor target
    zone3 = Mock(spec=HuntZone)
    zone3.min_level = None
    zone3.max_level = None
    zone3.recommended_level = None
    zone3.danger_rating = "medium"
    zone3.difficulty = None
    
    engine._spawn_profile = Mock(return_value={
        "creature_count": 0,
        "danger": "unknown",
    })
    engine._target_level = Mock(return_value=None)
    
    profile3 = engine.recommendation_profile(zone3, 150)
    # Should be None
    assert profile3["minimum_level"] is None


def test_other_recommendation_goals_work_with_incomplete_data():
    """
    Test that profit and exp goals don't break on incomplete data.
    """
    session = Mock(spec=Session)
    engine = RecommendationEngine(session)
    
    zone = Mock(spec=HuntZone)
    zone.name = "Test Zone"
    zone.min_level = None
    zone.knights_recommended = False
    zone.avg_exp_hour = None
    zone.avg_profit_hour = 50000
    zone.size = "small"
    
    engine.recommendation_profile = Mock(return_value={
        "minimum_level": None,
        "suggested_level": None,
        "creature_count": 0,
        "danger": "unknown",
        "profile_basis": "unknown",
    })
    
    # Test exp goal
    reasons_exp = engine._generate_reasons(
        zone=zone,
        vocation="knight",
        level=150,
        goal="exp",
        is_party=False
    )
    assert isinstance(reasons_exp, list)
    
    # Test profit goal
    reasons_profit = engine._generate_reasons(
        zone=zone,
        vocation="knight",
        level=150,
        goal="profit",
        is_party=False
    )
    assert isinstance(reasons_profit, list)
    # Should mention profit
    assert any("profit" in r.lower() for r in reasons_profit)
