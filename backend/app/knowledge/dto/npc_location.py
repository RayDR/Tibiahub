"""Provider-neutral NPC and named-location transfer objects."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


TOWN_LOCATION_KINDS = frozenset({"city", "settlement", "town", "village"})
AREA_LOCATION_KINDS = frozenset({"area", "continent", "island", "region"})
LOCATION_DESCRIPTION_MIN_CHARS = 40


def location_publication_ready(
    *,
    description: str | None,
    location_kind: str | None,
    region: str | None,
    parent_location: str | None,
    minimum_level: int | None,
    maximum_level: int | None,
    access_notes: str | None,
    npcs: tuple[NamedKnowledgeReference, ...] | list[Any],
    creatures: tuple[NamedKnowledgeReference, ...] | list[Any],
    quests: tuple[NamedKnowledgeReference, ...] | list[Any],
    sublocations: tuple[NamedKnowledgeReference, ...] | list[Any],
    nearby_locations: tuple[NamedKnowledgeReference, ...] | list[Any],
) -> bool:
    if description and len(" ".join(description.split())) >= LOCATION_DESCRIPTION_MIN_CHARS:
        return True

    semantic_groups = (
        bool(location_kind and location_kind.strip()),
        bool(region and region.strip()),
        bool(parent_location and parent_location.strip()),
        minimum_level is not None or maximum_level is not None,
        bool(access_notes and access_notes.strip()),
        bool(npcs or creatures or quests or sublocations or nearby_locations),
    )
    return sum(semantic_groups) >= 2


def canonical_place_entity_type(location_kind: str | None) -> str:
    """Classify only explicit provider kinds; unknown kinds remain locations."""
    normalized = " ".join((location_kind or "").strip().lower().split())
    if normalized in TOWN_LOCATION_KINDS:
        return "town"
    if normalized in AREA_LOCATION_KINDS:
        return "area"
    return "location"


@dataclass(frozen=True, slots=True)
class NamedKnowledgeReference:
    name: str


@dataclass(frozen=True, slots=True)
class NpcTradeReference:
    name: str
    price: int | None = None
    currency: str | None = None


@dataclass(frozen=True, slots=True)
class NpcDestinationReference:
    name: str
    price: int | None = None
    currency: str | None = None


@dataclass(frozen=True, slots=True)
class NpcKnowledgeDTO:
    external_id: str
    canonical_name: str
    slug: str
    aliases: tuple[str, ...] = ()
    title: str | None = None
    occupation: str | None = None
    sex: str | None = None
    location_name: str | None = None
    location_text: str | None = None
    location_names: tuple[NamedKnowledgeReference, ...] = ()
    location_mode: str | None = None
    description: str | None = None
    buys: tuple[NpcTradeReference, ...] = ()
    sells: tuple[NpcTradeReference, ...] = ()
    destinations: tuple[NpcDestinationReference, ...] = ()
    related_quests: tuple[NamedKnowledgeReference, ...] = ()
    image_reference: str | None = None
    source_reference: str | None = None
    provider_metadata: dict[str, Any] = field(default_factory=dict)
    supplied_fields: frozenset[str] = frozenset()
    is_partial: bool = False

    @property
    def language_neutral_id(self) -> str:
        return f"npc:tibiawiki:{self.external_id}"

    @property
    def sufficient_detail(self) -> bool:
        return bool(self.supplied_fields - {"canonical_name", "slug", "image_reference", "source_reference"})

    def to_canonical_data(self) -> dict[str, Any]:
        value = asdict(self)
        value["supplied_fields"] = sorted(self.supplied_fields)
        return value

    @classmethod
    def from_canonical_data(cls, value: dict[str, Any]) -> "NpcKnowledgeDTO":
        data = dict(value)
        data["aliases"] = tuple(data.get("aliases") or [])
        data["buys"] = tuple(NpcTradeReference(**entry) for entry in data.get("buys") or [])
        data["sells"] = tuple(NpcTradeReference(**entry) for entry in data.get("sells") or [])
        data["destinations"] = tuple(
            NpcDestinationReference(**entry) for entry in data.get("destinations") or []
        )
        data["location_names"] = tuple(
            NamedKnowledgeReference(**entry) for entry in data.get("location_names") or []
        )
        data["related_quests"] = tuple(
            NamedKnowledgeReference(**entry) for entry in data.get("related_quests") or []
        )
        data["supplied_fields"] = frozenset(data.get("supplied_fields") or [])
        return cls(**data)


@dataclass(frozen=True, slots=True)
class LocationKnowledgeDTO:
    external_id: str
    canonical_name: str
    slug: str
    aliases: tuple[str, ...] = ()
    location_kind: str | None = None
    region: str | None = None
    parent_location: str | None = None
    description: str | None = None
    premium_required: bool | None = None
    minimum_level: int | None = None
    maximum_level: int | None = None
    npcs: tuple[NamedKnowledgeReference, ...] = ()
    creatures: tuple[NamedKnowledgeReference, ...] = ()
    quests: tuple[NamedKnowledgeReference, ...] = ()
    sublocations: tuple[NamedKnowledgeReference, ...] = ()
    nearby_locations: tuple[NamedKnowledgeReference, ...] = ()
    access_notes: str | None = None
    image_reference: str | None = None
    source_reference: str | None = None
    provider_metadata: dict[str, Any] = field(default_factory=dict)
    supplied_fields: frozenset[str] = frozenset()
    is_partial: bool = False

    @property
    def language_neutral_id(self) -> str:
        return f"{self.canonical_entity_type}:tibiawiki:{self.external_id}"

    @property
    def canonical_entity_type(self) -> str:
        return canonical_place_entity_type(self.location_kind)

    @property
    def sufficient_detail(self) -> bool:
        return bool(self.supplied_fields - {"canonical_name", "slug", "image_reference", "source_reference"})

    @property
    def publication_ready(self) -> bool:
        return location_publication_ready(
            description=self.description,
            location_kind=self.location_kind,
            region=self.region,
            parent_location=self.parent_location,
            minimum_level=self.minimum_level,
            maximum_level=self.maximum_level,
            access_notes=self.access_notes,
            npcs=self.npcs,
            creatures=self.creatures,
            quests=self.quests,
            sublocations=self.sublocations,
            nearby_locations=self.nearby_locations,
        )

    def to_canonical_data(self) -> dict[str, Any]:
        value = asdict(self)
        value["supplied_fields"] = sorted(self.supplied_fields)
        return value

    @classmethod
    def from_canonical_data(cls, value: dict[str, Any]) -> "LocationKnowledgeDTO":
        data = dict(value)
        data["aliases"] = tuple(data.get("aliases") or [])
        for key in ("npcs", "creatures", "quests", "sublocations", "nearby_locations"):
            data[key] = tuple(NamedKnowledgeReference(**entry) for entry in data.get(key) or [])
        data["supplied_fields"] = frozenset(data.get("supplied_fields") or [])
        return cls(**data)
