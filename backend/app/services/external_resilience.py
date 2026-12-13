"""Bounded retry and circuit breaker for external JSON providers."""

from __future__ import annotations

import asyncio
import logging
import time

from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from threading import Lock
from typing import Any

import httpx

logger = logging.getLogger(__name__)


class ProviderCircuitOpen(RuntimeError):
    """Provider requests are temporarily suspended."""


class ProviderPayloadError(RuntimeError):
    """Provider returned an invalid JSON payload."""


@dataclass
class ProviderState:
    failures: int = 0
    open_until: float = 0.0


_STATE_LOCK = Lock()
_PROVIDER_STATE: dict[str, ProviderState] = {}
_RATE_LIMIT_UNTIL: dict[str, float] = {}


def _is_open(provider: str) -> bool:
    with _STATE_LOCK:
        state = _PROVIDER_STATE.get(provider)
        return bool(
            state and state.open_until > time.monotonic()
        )


def _record_success(provider: str) -> None:
    with _STATE_LOCK:
        _PROVIDER_STATE[provider] = ProviderState()


def _record_failure(
    provider: str,
    threshold: int,
    cooldown_seconds: float,
) -> None:
    with _STATE_LOCK:
        state = _PROVIDER_STATE.setdefault(
            provider, ProviderState()
        )
        state.failures += 1

        if state.failures >= threshold:
            state.open_until = max(
                state.open_until,
                time.monotonic() + cooldown_seconds,
            )


def _retry_after(value: str | None, default: float) -> float:
    if not value:
        return default

    try:
        seconds = int(value)
        return max(0.0, float(seconds))
    except (ValueError, OverflowError):
        pass

    try:
        deadline = parsedate_to_datetime(value)

        if deadline.tzinfo is None:
            deadline = deadline.replace(tzinfo=UTC)

        return max(
            0.0,
            (deadline - datetime.now(UTC)).total_seconds(),
        )
    except (ValueError, TypeError, OverflowError):
        return default


def _rate_limited(provider: str) -> bool:
    with _STATE_LOCK:
        return (
            _RATE_LIMIT_UNTIL.get(provider, 0.0)
            > time.monotonic()
        )


def _record_rate_limit(
    provider: str, cooldown: float,
) -> None:
    with _STATE_LOCK:
        _RATE_LIMIT_UNTIL[provider] = max(
            _RATE_LIMIT_UNTIL.get(provider, 0.0),
            time.monotonic() + cooldown,
        )


async def request_json_with_resilience(
    *,
    provider: str,
    url: str,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout_seconds: float = 15.0,
    retries: int = 2,
    retry_backoff_seconds: float = 0.4,
    circuit_failures: int = 3,
    circuit_cooldown_seconds: int = 30,
    circuit_scope: str | None = None,
) -> dict[str, Any]:

    circuit = (
        f"{provider}:{circuit_scope}"
        if circuit_scope else provider
    )

    last_error = None

    async with httpx.AsyncClient(
        timeout=timeout_seconds,
        headers=headers,
    ) as client:

        for attempt in range(max(0, retries) + 1):

            if _rate_limited(provider) or _is_open(circuit):
                if last_error is not None:
                    raise last_error

                raise ProviderCircuitOpen(
                    f"{circuit} temporarily unavailable"
                )

            try:
                response = await client.get(
                    url, params=params,
                )
                response.raise_for_status()

                try:
                    payload = response.json()
                except ValueError as exc:
                    raise ProviderPayloadError(
                        "Invalid provider JSON"
                    ) from exc

                if not isinstance(payload, dict):
                    raise ProviderPayloadError(
                        "Unexpected provider payload type"
                    )

            except httpx.HTTPStatusError as exc:
                status = exc.response.status_code

                logger.warning(
                    "provider_http_error provider=%s "
                    "scope=%s status=%s attempt=%s",
                    provider,
                    circuit_scope,
                    status,
                    attempt + 1,
                )

                if status == 429:
                    cooldown = _retry_after(
                        exc.response.headers.get("Retry-After"),
                        circuit_cooldown_seconds,
                    )

                    _record_rate_limit(provider, cooldown)
                    raise

                if status != 408 and not 500 <= status <= 599:
                    raise

                last_error = exc

            except (
                httpx.TimeoutException,
                httpx.NetworkError,
                httpx.RemoteProtocolError,
            ) as exc:

                logger.warning(
                    "provider_transport_error provider=%s "
                    "scope=%s error=%s attempt=%s",
                    provider,
                    circuit_scope,
                    type(exc).__name__,
                    attempt + 1,
                )

                last_error = exc

            except ProviderPayloadError:
                _record_failure(
                    circuit,
                    circuit_failures,
                    circuit_cooldown_seconds,
                )

                logger.warning(
                    "provider_invalid_payload provider=%s scope=%s",
                    provider,
                    circuit_scope,
                )
                raise

            else:
                _record_success(circuit)
                return payload

            _record_failure(
                circuit,
                circuit_failures,
                circuit_cooldown_seconds,
            )

            if (
                attempt >= retries
                or _is_open(circuit)
                or _rate_limited(provider)
            ):
                raise last_error

            await asyncio.sleep(
                retry_backoff_seconds * (attempt + 1)
            )

    raise RuntimeError("Provider request exhausted")
