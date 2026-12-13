import asyncio
import json

import httpx
import pytest

from app.assistant import openai_provider
from app.assistant.provider import (
    AssistantProviderError,
    AssistantProviderFormatError,
)
from app.assistant.schemas import AssistantProviderRequest


@pytest.mark.parametrize(
    "status,code,category",
    [
        (401, "invalid_api_key", "authentication"),
        (403, "permission_denied", "access_denied"),
        (403, "insufficient_permissions", "access_denied"),
        (403, "unsupported_country_region_territory", "region_restricted"),
        (404, "model_not_found", "model_unavailable"),
        (429, "insufficient_quota", "quota"),
        (429, "rate_limit_exceeded", "rate_limited"),
        (502, "server_error", "upstream_failure"),
    ],
)
def test_error_classification(status, code, category):
    response = httpx.Response(
        status,
        json={"error": {"code": code}},
    )

    result = openai_provider.classify_openai_http_error(
        response
    )

    assert result["status"] == status
    assert result["code"] == code
    assert result["category"] == category


@pytest.mark.parametrize(
    "body",
    [
        "Unexpected string",
        ["Unexpected list"],
        None,
        {"error": "Unexpected string"},
        {"error": ["Unexpected list"]},
        {"error": {"code": {"unexpected": True}}},
    ],
)
def test_unexpected_error_payload(body):
    response = httpx.Response(
        403, content=json.dumps(body).encode()
    )

    result = openai_provider.classify_openai_http_error(
        response
    )

    assert result["category"] == "access_denied"
    assert result["code"] == "unknown"


def test_non_json_error():
    response = httpx.Response(
        403, content=b"Forbidden"
    )

    result = openai_provider.classify_openai_http_error(
        response
    )

    assert result["category"] == "access_denied"
    assert result["structured_error"] is False


def install_transport(monkeypatch, response):
    original_client = httpx.AsyncClient

    def client(*args, **kwargs):
        return original_client(
            *args,
            transport=httpx.MockTransport(
                lambda request: response
            ),
            **kwargs,
        )

    monkeypatch.setattr(
        openai_provider.httpx,
        "AsyncClient",
        client,
    )


def generate():
    provider = openai_provider.OpenAIAssistantProvider(
        api_key="TEST_PRIVATE_KEY",
        model="test-model",
        timeout_seconds=1,
    )

    request = AssistantProviderRequest(
        instructions="PRIVATE_INSTRUCTIONS",
        input_items=[
            {"role": "user", "content": "PRIVATE_MESSAGE"}
        ],
        tools=[],
    )

    return asyncio.run(provider.generate(request))


def test_logs_do_not_expose_private_data(
    monkeypatch, caplog,
):
    install_transport(
        monkeypatch,
        httpx.Response(
            403,
            json={
                "error": {
                    "code": "permission_denied",
                    "type": "PRIVATE_ERROR_TYPE",
                    "message": "PRIVATE_ERROR_MESSAGE",
                }
            },
        ),
    )

    with pytest.raises(AssistantProviderError):
        generate()

    assert "category=access_denied" in caplog.text
    assert "code=permission_denied" in caplog.text

    for value in (
        "TEST_PRIVATE_KEY",
        "PRIVATE_INSTRUCTIONS",
        "PRIVATE_MESSAGE",
        "PRIVATE_ERROR_TYPE",
        "PRIVATE_ERROR_MESSAGE",
    ):
        assert value not in caplog.text


@pytest.mark.parametrize(
    "body",
    [
        b"invalid json",
        b"[]",
        b'"unexpected"',
        b"null",
        b"{}",
    ],
)
def test_invalid_success_payload(monkeypatch, body):
    install_transport(
        monkeypatch,
        httpx.Response(200, content=body),
    )

    with pytest.raises(AssistantProviderFormatError):
        generate()
