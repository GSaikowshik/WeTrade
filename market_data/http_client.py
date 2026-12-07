"""Shared async HTTP transport with rate limiting, browser headers, and retries."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import logging
import time
from typing import Any, Callable, Optional

import httpx

from market_data.exceptions import (
    ProviderBlockedError,
    ProviderError,
    ProviderRateLimitError,
)

logger = logging.getLogger(__name__)

DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)


def parse_retry_after(header_value: Optional[str], default_seconds: float = 60.0) -> float:
    """Parses an HTTP Retry-After header (seconds or HTTP-date) into delay seconds."""
    if not header_value:
        return default_seconds
    raw = header_value.strip()
    try:
        secs = float(raw)
        return max(1.0, secs)
    except ValueError:
        pass
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        delta = (dt - datetime.now(timezone.utc)).total_seconds()
        return max(1.0, delta)
    except Exception:
        return default_seconds


class ProviderHealthTracker:
    """Tracks temporary unhealthy cooldown windows for upstream providers."""

    def __init__(self, source_name: str, clock: Callable[[], float] = time.monotonic):
        self.source_name = source_name
        self._clock = clock
        self._unhealthy_until: Optional[float] = None
        self._unhealthy_reason: Optional[str] = None

    def is_healthy(self) -> bool:
        if self._unhealthy_until is None:
            return True
        if self._clock() >= self._unhealthy_until:
            self._unhealthy_until = None
            self._unhealthy_reason = None
            return True
        return False

    def mark_unhealthy(self, seconds: float, reason: str) -> None:
        until = self._clock() + max(1.0, seconds)
        if self._unhealthy_until is None or until > self._unhealthy_until:
            self._unhealthy_until = until
            self._unhealthy_reason = reason
        logger.warning(
            "Marking %s unhealthy for %.1fs: %s",
            self.source_name,
            seconds,
            reason,
        )

    def ensure_healthy(self) -> None:
        if not self.is_healthy():
            remaining = max(0.0, (self._unhealthy_until or 0.0) - self._clock())
            raise ProviderBlockedError(
                f"{self.source_name} is in unhealthy cooldown ({remaining:.1f}s remaining): {self._unhealthy_reason}"
            )


class AsyncRateLimiter:
    """Async rate limiter enforcing at most `max_per_sec` requests per source."""

    def __init__(
        self,
        max_per_sec: float = 1.0,
        clock: Callable[[], float] = time.monotonic,
        sleeper: Callable[[float], Any] = asyncio.sleep,
    ):
        self.min_interval = 1.0 / max_per_sec if max_per_sec > 0 else 0.0
        self._clock = clock
        self._sleeper = sleeper
        self._lock = asyncio.Lock()
        self._last_request_at: Optional[float] = None

    async def acquire(self) -> None:
        if self.min_interval <= 0:
            return
        async with self._lock:
            now = self._clock()
            if self._last_request_at is not None:
                elapsed = now - self._last_request_at
                wait_for = self.min_interval - elapsed
                if wait_for > 0:
                    await self._sleeper(wait_for)
            self._last_request_at = self._clock()


class ResilientHttpClient:
    """
    Wraps httpx.AsyncClient with:
    - 10s default timeout
    - Browser-like User-Agent
    - Max 2 retries with exponential backoff (0.5s, 1.0s)
    - Per-source rate limit (max 1 request/second by default)
    - Explicit 429/418 Retry-After and 451/403 geo/block errors
    """

    def __init__(
        self,
        source_name: str,
        timeout_seconds: float = 10.0,
        max_retries: int = 2,
        rate_limit_per_sec: float = 1.0,
        backoff_base_seconds: float = 0.5,
        client: Optional[httpx.AsyncClient] = None,
        extra_headers: Optional[dict[str, str]] = None,
        clock: Callable[[], float] = time.monotonic,
        sleeper: Callable[[float], Any] = asyncio.sleep,
    ):
        self.source_name = source_name
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries
        self.backoff_base_seconds = backoff_base_seconds
        self._external_client = client
        self._sleeper = sleeper
        self._rate_limiter = AsyncRateLimiter(
            max_per_sec=rate_limit_per_sec,
            clock=clock,
            sleeper=sleeper,
        )
        self.default_headers = {
            "User-Agent": DEFAULT_USER_AGENT,
            "Accept-Language": "en-US,en;q=0.9",
            "Accept": "application/json,text/plain,*/*",
        }
        if extra_headers:
            self.default_headers.update(extra_headers)

    async def get(
        self,
        url: str,
        params: Optional[dict[str, Any]] = None,
        headers: Optional[dict[str, str]] = None,
        follow_redirects: bool = True,
        raise_on_401_403: bool = True,
    ) -> httpx.Response:
        merged_headers = dict(self.default_headers)
        if headers:
            merged_headers.update(headers)

        last_exc: Optional[Exception] = None
        for attempt in range(self.max_retries + 1):
            await self._rate_limiter.acquire()
            try:
                if self._external_client is not None:
                    resp = await self._external_client.get(
                        url,
                        params=params,
                        headers=merged_headers,
                        timeout=self.timeout_seconds,
                        follow_redirects=follow_redirects,
                    )
                else:
                    async with httpx.AsyncClient(
                        timeout=self.timeout_seconds,
                        follow_redirects=follow_redirects,
                        headers=merged_headers,
                    ) as c:
                        resp = await c.get(url, params=params)

                if resp.status_code in (429, 418):
                    retry_after = parse_retry_after(resp.headers.get("Retry-After"))
                    raise ProviderRateLimitError(
                        f"{self.source_name} returned HTTP {resp.status_code} (Retry-After={retry_after:.0f}s) for {url}",
                        retry_after=retry_after,
                    )

                if resp.status_code == 451 or resp.status_code in (401, 403):
                    if raise_on_401_403 or resp.status_code == 451:
                        raise ProviderBlockedError(
                            f"{self.source_name} returned HTTP {resp.status_code} for {url}"
                        )
                    return resp

                if resp.status_code >= 500:
                    last_exc = ProviderError(
                        f"{self.source_name} returned transient HTTP {resp.status_code}"
                    )
                elif resp.status_code >= 400:
                    raise ProviderError(
                        f"{self.source_name} returned HTTP {resp.status_code} for {url}"
                    )
                else:
                    return resp

            except (ProviderBlockedError, ProviderRateLimitError):
                raise
            except ProviderError as exc:
                if "transient HTTP" not in str(exc):
                    raise
                last_exc = exc
            except (httpx.TimeoutException, httpx.RequestError) as exc:
                last_exc = ProviderError(f"{self.source_name} network error: {exc}")

            if attempt < self.max_retries:
                delay = self.backoff_base_seconds * (2 ** attempt)
                await self._sleeper(delay)

        raise last_exc or ProviderError(f"{self.source_name} request failed")
