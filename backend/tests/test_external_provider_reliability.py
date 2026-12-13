import asyncio

import httpx
import pytest

from app.services import external_resilience as resilience
from app.services import tibia_api


@pytest.fixture(autouse=True)
def isolated_circuits(monkeypatch):
    monkeypatch.setattr(
        resilience, "_PROVIDER_STATE", {}
    )
    monkeypatch.setattr(
        resilience, "_RATE_LIMIT_UNTIL", {}
    )


@pytest.fixture
def transport(monkeypatch):
    original_client = httpx.AsyncClient
    calls = []

    def install(handler):
        def dispatch(request):
            calls.append(request)
            return handler(request)

        def client(*args, **kwargs):
            return original_client(
                *args,
                transport=httpx.MockTransport(dispatch),
                **kwargs,
            )

        monkeypatch.setattr(
            resilience.httpx, "AsyncClient", client
        )

        return calls

    return install


def request(scope="character", **kwargs):
    options = {
        "provider": "test-provider",
        "circuit_scope": scope,
        "url": f"https://provider.test/{scope}",
        "retry_backoff_seconds": 0,
    }

    options.update(kwargs)

    return asyncio.run(
        resilience.request_json_with_resilience(**options)
    )


@pytest.mark.parametrize("status", [401, 403, 404])
def test_permanent_http_error_not_retried(
    transport, status,
):
    calls = transport(
        lambda req: httpx.Response(status)
    )

    with pytest.raises(httpx.HTTPStatusError) as error:
        request()

    assert error.value.response.status_code == status
    assert len(calls) == 1
    assert not resilience._is_open(
        "test-provider:character"
    )


def test_transient_failure_then_success(transport):
    responses = iter([
        httpx.Response(502),
        httpx.Response(200, json={"ok": True}),
    ])

    calls = transport(lambda req: next(responses))

    assert request() == {"ok": True}
    assert len(calls) == 2


def test_character_failure_does_not_block_creatures(
    transport,
):
    def handler(req):
        if req.url.path == "/character":
            return httpx.Response(502)

        return httpx.Response(
            200, json={"creatures": []},
        )

    calls = transport(handler)

    with pytest.raises(httpx.HTTPStatusError):
        request(circuit_failures=1)

    with pytest.raises(resilience.ProviderCircuitOpen):
        request()

    assert request("creatures") == {"creatures": []}
    assert len(calls) == 2


def test_rate_limit_applies_to_provider(transport):
    calls = transport(
        lambda req: httpx.Response(
            429,
            headers={"Retry-After": "120"},
        )
    )

    with pytest.raises(httpx.HTTPStatusError):
        request()

    with pytest.raises(resilience.ProviderCircuitOpen):
        request("creatures")

    assert len(calls) == 1


def test_invalid_json_is_not_success(transport):
    calls = transport(
        lambda req: httpx.Response(
            200, content=b"invalid json",
        )
    )

    with pytest.raises(resilience.ProviderPayloadError):
        request()

    assert len(calls) == 1


def test_timeout_is_retried_with_limit(transport):
    def handler(req):
        raise httpx.ReadTimeout(
            "simulated timeout",
            request=req,
        )

    calls = transport(handler)

    with pytest.raises(httpx.ReadTimeout):
        request(retries=2)

    assert len(calls) == 3


def test_tibiadata_character_not_found(
    transport, monkeypatch,
):
    monkeypatch.setattr(
        tibia_api.settings, "USE_MOCK_DATA", False
    )

    calls = transport(
        lambda req: httpx.Response(404)
    )

    result = asyncio.run(
        tibia_api.get_character_info("Test Knight")
    )

    assert result is None
    assert len(calls) == 1


def test_tibiadata_character_outage_is_not_not_found(
    transport, monkeypatch,
):
    monkeypatch.setattr(
        tibia_api.settings, "USE_MOCK_DATA", False
    )

    calls = transport(
        lambda req: httpx.Response(502)
    )

    async def no_wait(*args, **kwargs):
        return None

    monkeypatch.setattr(
        resilience.asyncio, "sleep", no_wait
    )

    with pytest.raises(tibia_api.TibiaAPIError):
        asyncio.run(
            tibia_api.get_character_info("Test Knight")
        )

    assert len(calls) == 3
