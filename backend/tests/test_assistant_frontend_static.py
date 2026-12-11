import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def read(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf-8")


def read_json(relative: str) -> dict:
    return json.loads(read(relative))


def test_home_uses_functional_assistant_with_loading_and_failure_states():
    home = read("frontend/src/pages/HomePage.tsx")
    chat = read("frontend/src/components/assistant/AssistantChat.tsx")
    service = read("frontend/src/services/assistant.ts")
    assert "<AssistantChat />" in home
    assert "assistantApi.ask" in chat
    assert 'role="status"' in chat and 'role="alert"' in chat
    assert "disabled={loading" in chat
    assert "'/assistant/'" in service


def test_assistant_transport_timeout_exceeds_backend_without_changing_global_timeout():
    assistant_service = read("frontend/src/services/assistant.ts")
    global_service = read("frontend/src/services/api.ts")
    assert "ASSISTANT_REQUEST_TIMEOUT_MS = 75000" in assistant_service
    assert "timeout: ASSISTANT_REQUEST_TIMEOUT_MS" in assistant_service
    assert "REQUEST_TIMEOUT_MS = 10000" in global_service
    assert "timeout: REQUEST_TIMEOUT_MS" in global_service


def test_structured_response_renders_entity_links_routes_and_maps():
    message = read("frontend/src/components/assistant/AssistantMessage.tsx")
    entity = read("frontend/src/components/assistant/AssistantEntity.tsx")
    routes = read("frontend/src/components/assistant/AssistantRouteSteps.tsx")
    maps = read("frontend/src/components/assistant/AssistantMapReference.tsx")
    assert 'data-testid="assistant-structured-response"' in message
    assert "<AssistantEntity" in message
    assert "to={entity.detail_route}" in entity
    assert "route.steps.map" in routes
    assert "<AssistantMapReference" in routes
    assert "src={map.image_url}" in maps


def test_conversation_context_and_bilingual_strings_are_wired():
    chat = read("frontend/src/components/assistant/AssistantChat.tsx")
    english = read_json("frontend/src/locales/en/assistant.json")
    spanish = read_json("frontend/src/locales/es/assistant.json")
    portuguese = read_json("frontend/src/locales/pt-BR/assistant.json")
    assert "known_access_unlocks" in chat
    assert "sessionStorage.setItem" in chat
    assert english["starters"]["hunt"] == "Where can I hunt Werewolves?"
    assert spanish["starters"]["hunt"] == "¿Dónde puedo cazar Werewolves?"
    assert portuguese["starters"]["hunt"] == "Onde posso caçar Werewolves?"


def test_boss_metadata_changes_the_type_label_but_is_not_rendered_as_a_raw_row():
    entity = read("frontend/src/components/assistant/AssistantEntity.tsx")
    labels = {
        locale: read_json(f"frontend/src/locales/{locale}/assistant.json")["entity"]["types"]["boss"]
        for locale in ("en", "es", "pt-BR")
    }
    assert "entity.metadata?.is_boss === true" in entity
    assert "key !== 'is_boss'" in entity
    assert labels == {"en": "Boss", "es": "Boss", "pt-BR": "Chefe"}
