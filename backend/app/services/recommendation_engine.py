"""
Advanced Recommendation Engine for Hunt Zones

This service provides intelligent recommendations based on:
- Character level
- Vocation
- Party composition
- Goal (exp, profit, both)
- Player skill level

Algorithm considers multiple factors to suggest optimal hunting spots.
"""

import math
from typing import List, Dict, Optional, Any
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload
from ..models.hunt_zone import HuntZone
from ..models.creature import Creature
from ..models.spawn_location import SpawnLocation
from ..schemas import Vocation


class RecommendationEngine:
    """Advanced recommendation engine for hunt zones"""
    
    # Vocation characteristics
    VOCATION_PROFILES = {
        'knight': {
            'melee': True,
            'range': False,
            'magic': False,
            'healing': False,
            'tank': True,
            'preferred_spawns': ['close_range', 'crowded'],
        },
        'paladin': {
            'melee': False,
            'range': True,
            'magic': False,
            'healing': False,
            'tank': False,
            'preferred_spawns': ['ranged', 'open'],
        },
        'sorcerer': {
            'melee': False,
            'range': False,
            'magic': True,
            'healing': False,
            'tank': False,
            'preferred_spawns': ['area_magic', 'grouped'],
        },
        'druid': {
            'melee': False,
            'range': False,
            'magic': True,
            'healing': True,
            'tank': False,
            'preferred_spawns': ['area_magic', 'healing_safe'],
        },
        'monk': {
            'melee': True,
            'range': False,
            'magic': True,
            'healing': True,
            'tank': False,
            'preferred_spawns': ['hybrid', 'versatile'],
        },
    }
    
    # Party synergies
    PARTY_SYNERGIES = {
        ('knight', 'druid'): 1.3,  # Classic tank + healer
        ('knight', 'sorcerer'): 1.2,  # Tank + damage
        ('knight', 'paladin'): 1.15,  # Mixed damage
        ('paladin', 'druid'): 1.2,  # Range + support
        ('sorcerer', 'druid'): 1.25,  # Double mage
        ('knight', 'sorcerer', 'druid'): 1.5,  # Full team hunt
        ('knight', 'paladin', 'sorcerer', 'druid'): 1.8,  # Optimal 4-man
    }
    
    def __init__(self, db: Session):
        self.db = db
    
    def get_solo_recommendations(
        self,
        vocation: Vocation,
        level: int,
        goal: str = 'exp',  # 'exp', 'profit', 'balanced'
        limit: int = 10,
        skip: int = 0,
        preferred_zone: str | None = None,
    ) -> List[Dict[str, Any]]:
        """
        Get hunt zone recommendations for solo player
        
        Args:
            vocation: Player vocation
            level: Player level
            goal: Hunting goal (exp/profit/balanced)
            limit: Maximum number of recommendations
            
        Returns:
            List of recommended zones with scores
        """
        # Get zones within appropriate level range
        level_min = max(1, level - 50)
        level_max = level + 20
        
        zones = self.db.query(HuntZone).options(
            selectinload(HuntZone.creature_spawns).selectinload(SpawnLocation.creature).selectinload(Creature.weaknesses),
            selectinload(HuntZone.creature_spawns).selectinload(SpawnLocation.creature).selectinload(Creature.resistances),
            selectinload(HuntZone.creature_spawns).selectinload(SpawnLocation.creature).selectinload(Creature.loot_items),
            selectinload(HuntZone.quest),
        ).filter(
            HuntZone.min_level <= level_max,
            or_(HuntZone.max_level.is_(None), HuntZone.max_level >= level_min),
        ).all()
        
        recommendations = []
        
        for zone in zones:
            score = self._calculate_solo_score(zone, vocation, level, goal)
            preferred_key = (preferred_zone or "").strip().casefold()
            if preferred_key and preferred_key in {str(zone.id), (zone.slug or "").casefold(), zone.name.casefold()}:
                score += 120
            
            if score > 0:
                recommendations.append({
                    'zone': zone,
                    'score': score,
                    'reasons': self._generate_reasons(zone, vocation, level, goal, is_party=False),
                    'estimated_exp': self._estimate_exp(zone, level, vocation),
                    'estimated_profit': self._estimate_profit(zone, level, vocation),
                    'is_preselected': bool(preferred_key and preferred_key in {str(zone.id), (zone.slug or "").casefold(), zone.name.casefold()}),
                })
        
        # Sort by score descending
        recommendations.sort(key=lambda x: x['score'], reverse=True)
        
        return recommendations[skip:skip + limit]
    
    def get_party_recommendations(
        self,
        party_composition: List[Dict[str, Any]],  # [{'vocation': 'knight', 'level': 100}, ...]
        goal: str = 'exp',
        limit: int = 10,
        skip: int = 0,
    ) -> List[Dict[str, Any]]:
        """
        Get hunt zone recommendations for party
        
        Args:
            party_composition: List of party members with vocation and level
            goal: Hunting goal
            limit: Maximum number of recommendations
            
        Returns:
            List of recommended zones optimized for party
        """
        if not party_composition:
            return []
        
        # Calculate average level
        avg_level = sum(member['level'] for member in party_composition) / len(party_composition)
        
        # Get vocations
        vocations = tuple(sorted([member['vocation'] for member in party_composition]))
        
        # Determine level range
        min_level = int(avg_level - 30)
        max_level = int(avg_level + 30)
        
        zones = self.db.query(HuntZone).options(
            selectinload(HuntZone.creature_spawns).selectinload(SpawnLocation.creature).selectinload(Creature.weaknesses),
            selectinload(HuntZone.creature_spawns).selectinload(SpawnLocation.creature).selectinload(Creature.resistances),
            selectinload(HuntZone.creature_spawns).selectinload(SpawnLocation.creature).selectinload(Creature.loot_items),
            selectinload(HuntZone.quest),
        ).filter(
            HuntZone.min_level <= max_level,
            or_(HuntZone.max_level.is_(None), HuntZone.max_level >= min_level),
        ).all()
        
        recommendations = []
        
        for zone in zones:
            score = self._calculate_party_score(zone, party_composition, goal)
            
            if score > 0:
                recommendations.append({
                    'zone': zone,
                    'score': score,
                    'reasons': self._generate_party_reasons(zone, party_composition, goal),
                    'synergy_bonus': self._calculate_synergy(vocations),
                    'estimated_exp': self._estimate_party_exp(zone, party_composition),
                    'estimated_profit': self._estimate_party_profit(zone, party_composition),
                })
        
        recommendations.sort(key=lambda x: x['score'], reverse=True)
        
        return recommendations[skip:skip + limit]
    
    def _calculate_solo_score(
        self,
        zone: HuntZone,
        vocation: Vocation,
        level: int,
        goal: str
    ) -> float:
        """Calculate recommendation score for solo hunting"""
        profile = self._spawn_profile(zone)
        score = 10.0
        
        # Check if zone is recommended for vocation
        vocation_name = vocation.value if isinstance(vocation, Vocation) else str(vocation)
        vocation_field = f"{vocation_name}s_recommended"
        if hasattr(zone, vocation_field) and getattr(zone, vocation_field):
            score += 50
        
        # Level appropriateness. Imported TibiaWiki locations often have no curated
        # level metadata (min_level=0). In that case use the creatures that are
        # actually connected to the zone instead of silently assigning a zero score.
        target_level = self._target_level(zone, profile)
        if target_level is not None:
            level_diff = abs(target_level - level)
            score += max(0, 42 - level_diff * 0.55)
            if level < target_level - 35:
                score -= min(35, (target_level - level - 35) * 0.65)
            elif level > target_level + 75:
                score -= min(28, (level - target_level - 75) * 0.35)

        # A known spawn is useful recommendation evidence even when hourly rates and
        # vocation flags have not yet been curated.
        score += min(18, profile["creature_count"] * 2.5)
        if profile["raw_experience"]:
            score += min(18, math.log10(profile["raw_experience"] + 1) * 3.5)
        
        # Goal-based scoring
        if goal == 'exp' and zone.avg_exp_hour:
            score += min(zone.avg_exp_hour / 10000, 20)
        elif goal == 'profit' and zone.avg_profit_hour:
            score += min(zone.avg_profit_hour / 1000, 20)
        elif goal == 'balanced':
            if zone.avg_exp_hour and zone.avg_profit_hour:
                score += min((zone.avg_exp_hour / 10000 + zone.avg_profit_hour / 1000) / 2, 20)
        
        # Difficulty consideration
        if zone.difficulty:
            difficulty_map = {
                'Trivial': -10,
                'Easy': 5,
                'Medium': 10,
                'Hard': 0,
                'Extreme': -20
            }
            score += difficulty_map.get(zone.difficulty, 0)
        
        return max(0, score)
    
    def _calculate_party_score(
        self,
        zone: HuntZone,
        party: List[Dict[str, Any]],
        goal: str
    ) -> float:
        """Calculate recommendation score for party hunting"""
        profile = self._spawn_profile(zone)
        base_score = 10.0
        
        # Check vocations match
        vocation_matches = 0
        for member in party:
            vocation = member['vocation']
            vocation_field = f"{vocation}s_recommended"
            if hasattr(zone, vocation_field) and getattr(zone, vocation_field):
                vocation_matches += 1
        
        base_score += (vocation_matches / len(party)) * 40
        
        # Party synergy
        vocations = tuple(sorted([m['vocation'] for m in party]))
        synergy = self._calculate_synergy(vocations)
        base_score += synergy * 30
        
        # Level appropriateness
        avg_level = sum(m['level'] for m in party) / len(party)
        target_level = self._target_level(zone, profile)
        if target_level is not None:
            level_diff = abs(target_level - avg_level)
            if level_diff <= 15:
                base_score += 30
            elif level_diff <= 30:
                base_score += 15
        
        base_score += min(15, profile["creature_count"] * 2)
        return max(0, base_score)

    @staticmethod
    def _spawn_profile(zone: HuntZone) -> Dict[str, Any]:
        """Build a conservative, explainable profile from unique non-boss spawns."""
        creatures = []
        seen = set()
        for spawn in zone.creature_spawns:
            creature = spawn.creature
            if not creature or creature.id in seen or creature.is_boss:
                continue
            seen.add(creature.id)
            creatures.append(creature)
        if not creatures:
            return {"creature_count": 0, "raw_experience": None, "suggested_level": 8, "danger": "unknown"}

        threats = sorted(
            max(1, int((creature.hitpoints + creature.experience) / 30))
            for creature in creatures
            if creature.hitpoints is not None and creature.experience is not None
        )
        # The upper quartile is less vulnerable to one exceptional creature than max.
        threat = threats[min(len(threats) - 1, int((len(threats) - 1) * 0.75))] if threats else None
        suggested = max(8, min(1000, threat)) if threat is not None else None
        if suggested is None:
            danger = "unknown"
        elif suggested < 35:
            danger = "low"
        elif suggested < 90:
            danger = "moderate"
        elif suggested < 180:
            danger = "high"
        else:
            danger = "extreme"
        return {
            "creature_count": len(creatures),
            "raw_experience": (
                sum(max(0, creature.experience) for creature in creatures)
                if all(creature.experience is not None for creature in creatures)
                else None
            ),
            "suggested_level": suggested,
            "danger": danger,
        }

    def _target_level(self, zone: HuntZone, profile: Dict[str, Any]) -> int | None:
        if zone.recommended_level and zone.recommended_level > 0:
            return zone.recommended_level
        if zone.min_level and zone.min_level > 0:
            return zone.min_level
        return profile["suggested_level"]

    def recommendation_profile(self, zone: HuntZone, player_level: int) -> Dict[str, Any]:
        profile = self._spawn_profile(zone)
        target = self._target_level(zone, profile)
        minimum = (
            zone.min_level
            if zone.min_level is not None and zone.min_level > 0
            else max(8, target - 20) if target is not None else None
        )
        maximum = zone.max_level if zone.max_level and zone.max_level > 0 else None
        if minimum is None or target is None:
            level_fit = "unknown"
        elif player_level < minimum:
            level_fit = "below_range"
        elif maximum is not None and player_level > maximum:
            level_fit = "too_low"
        elif player_level > target + 75:
            level_fit = "too_low"
        elif abs(player_level - target) <= 30:
            level_fit = "strong"
        else:
            level_fit = "viable"
        return {
            **profile,
            "minimum_level": minimum,
            "suggested_level": target,
            "level_fit": level_fit,
            "danger": (zone.danger_rating or zone.difficulty or profile["danger"]).lower(),
            "profile_basis": (
                "curated" if (zone.recommended_level or (zone.min_level and zone.min_level > 0))
                else "spawn_profile" if target is not None
                else "unknown"
            ),
        }
    
    def _calculate_synergy(self, vocations: tuple) -> float:
        """Calculate party synergy bonus"""
        return self.PARTY_SYNERGIES.get(vocations, 1.0)
    
    def _generate_reasons(
        self,
        zone: HuntZone,
        vocation: Vocation,
        level: int,
        goal: str,
        is_party: bool = False
    ) -> List[str]:
        """Generate human-readable reasons for recommendation"""
        reasons = []
        
        vocation_name = vocation.value if isinstance(vocation, Vocation) else str(vocation)
        vocation_field = f"{vocation_name}s_recommended"
        if hasattr(zone, vocation_field) and getattr(zone, vocation_field):
            reasons.append(f"Recommended for {vocation_name}s")

        profile = self.recommendation_profile(zone, level)
        if profile["profile_basis"] == "spawn_profile":
            reasons.append(f"Matched from {profile['creature_count']} known creature spawns")
        
        if profile["minimum_level"] is not None:
            level_diff = profile["minimum_level"] - level
            if level_diff <= 0:
                reasons.append("Suitable for your level")
            elif level_diff <= 10:
                reasons.append("Slightly challenging (good for exp)")
        
        if goal == 'exp' and zone.avg_exp_hour:
            reasons.append(f"High exp rate: {zone.avg_exp_hour:,}/h")
        
        if goal == 'profit' and zone.avg_profit_hour:
            reasons.append(f"Good profit: {zone.avg_profit_hour:,}k/h")
        
        if zone.size:
            reasons.append(f"{zone.size} spawn size")
        
        return reasons
    
    def _generate_party_reasons(
        self,
        zone: HuntZone,
        party: List[Dict[str, Any]],
        goal: str
    ) -> List[str]:
        """Generate reasons for party recommendations"""
        reasons = []
        
        vocations = [m['vocation'] for m in party]
        vocation_key = tuple(sorted(vocations))
        
        synergy = self._calculate_synergy(vocation_key)
        if synergy > 1.2:
            reasons.append("Strong vocation coverage for this party")
        
        # Check if has tank
        if 'knight' in vocations:
            reasons.append("Tank available for blocking")
        
        # Check if has healer
        if 'druid' in vocations or 'monk' in vocations:
            reasons.append("Healer available for support")
        
        # Check for area damage
        if 'sorcerer' in vocations or 'druid' in vocations:
            reasons.append("Area damage dealers for efficiency")
        
        return reasons
    
    def _estimate_exp(self, zone: HuntZone, level: int, vocation: Vocation) -> Optional[int]:
        """Estimate experience per hour"""
        return zone.avg_exp_hour
    
    def _estimate_profit(self, zone: HuntZone, level: int, vocation: Vocation) -> Optional[int]:
        """Estimate profit per hour"""
        if zone.avg_profit_hour:
            return zone.avg_profit_hour
        return None
    
    def _estimate_party_exp(self, zone: HuntZone, party: List[Dict[str, Any]]) -> Optional[int]:
        """Estimate party experience per hour"""
        return zone.avg_exp_hour
    
    def _estimate_party_profit(self, zone: HuntZone, party: List[Dict[str, Any]]) -> Optional[int]:
        """Estimate party profit per hour"""
        if zone.avg_profit_hour:
            return zone.avg_profit_hour
        return None


def get_recommendation_engine(db: Session) -> RecommendationEngine:
    """Get recommendation engine instance"""
    return RecommendationEngine(db)
