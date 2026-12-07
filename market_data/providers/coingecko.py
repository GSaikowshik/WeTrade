"""CoinGecko public REST API metadata adapter (strictly non-execution metadata)."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
import json
import time
from typing import Any, Callable, Optional, Sequence

from pydantic import BaseModel, ConfigDict

from market_data.cache import TTLCache
from market_data.config import MarketDataConfig, load_config
from market_data.exceptions import (
    ProviderBlockedError,
    ProviderError,
    ProviderRateLimitError,
)
from market_data.http_client import ProviderHealthTracker, ResilientHttpClient
from market_data.market_hours import ensure_utc

COINGECKO_BASE_URL = "https://api.coingecko.com/api/v3"


class CoinMetadata(BaseModel):
    """Metadata and approximate display market cap/price from CoinGecko (always delayed)."""

    model_config = ConfigDict(frozen=True)

    id: str
    symbol: str
    name: str
    image_url: Optional[str] = None
    market_cap_rank: Optional[int] = None
    market_cap: Optional[Decimal] = None
    current_price: Optional[Decimal] = None
    vs_currency: str = "INR"
    price_change_percentage_24h: Optional[Decimal] = None
    source: str = "coingecko"
    data_status: str = "delayed"
    observed_at: datetime
    received_at: datetime


class SimplePriceSnapshot(BaseModel):
    model_config = ConfigDict(frozen=True)

    coin_id: str
    prices: dict[str, Decimal]
    source: str = "coingecko"
    data_status: str = "delayed"
    observed_at: datetime
    received_at: datetime


def _opt_dec(val: Any) -> Optional[Decimal]:
    if val is None or val == "":
        return None
    return val if isinstance(val, Decimal) else Decimal(str(val))


class CoinGeckoMetadataProvider:
    """
    Metadata-only adapter for CoinGecko (names, logos, market caps, approximate INR display).
    Enforces a strict rate limit (1 request per 6 seconds) and NEVER serves execution prices.
    Not included in CryptoChain.
    """

    name = "coingecko"

    def __init__(
        self,
        config: Optional[MarketDataConfig] = None,
        http_client: Optional[ResilientHttpClient] = None,
        cache: Optional[TTLCache[Any]] = None,
        clock: Callable[[], float] = time.monotonic,
        now_fn: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ):
        self.config = config or load_config()
        self.http = http_client or ResilientHttpClient(
            source_name=self.name,
            timeout_seconds=self.config.request_timeout_seconds,
            max_retries=self.config.max_retries,
            rate_limit_per_sec=self.config.coingecko_rate_limit_per_sec,
            clock=clock,
        )
        self.cache = cache or TTLCache[Any](clock=clock)
        self.health = ProviderHealthTracker(source_name=self.name, clock=clock)
        self._now_fn = now_fn

    async def _request_json(
        self,
        path: str,
        params: Optional[dict[str, Any]] = None,
    ) -> tuple[Any, datetime]:
        self.health.ensure_healthy()
        url = f"{COINGECKO_BASE_URL}{path}"
        try:
            resp = await self.http.get(url, params=params)
            received_at = ensure_utc(self._now_fn())
            return json.loads(resp.text, parse_float=Decimal), received_at
        except ProviderRateLimitError as exc:
            self.health.mark_unhealthy(exc.retry_after, str(exc))
            raise
        except ProviderBlockedError as exc:
            self.health.mark_unhealthy(self.config.geo_block_cooldown_seconds, str(exc))
            raise
        except (ProviderError, json.JSONDecodeError) as exc:
            raise ProviderError(f"CoinGecko request failed for {path}: {exc}") from exc

    async def get_coin_list(self) -> list[dict[str, str]]:
        cache_key = "coingecko:coins_list"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        payload, _ = await self._request_json("/coins/list")
        if not isinstance(payload, list):
            raise ProviderError("Malformed CoinGecko /coins/list payload")
        await self.cache.set(cache_key, payload, ttl_seconds=3600.0)
        return payload

    async def get_simple_price(
        self,
        ids: Sequence[str],
        vs_currencies: Sequence[str] = ("usd", "inr"),
    ) -> list[SimplePriceSnapshot]:
        joined_ids = ",".join(i.strip().lower() for i in ids if i.strip())
        joined_vs = ",".join(v.strip().lower() for v in vs_currencies if v.strip())
        cache_key = f"coingecko:simple:{joined_ids}:{joined_vs}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        payload, received_at = await self._request_json(
            "/simple/price",
            params={"ids": joined_ids, "vs_currencies": joined_vs},
        )
        if not isinstance(payload, dict):
            raise ProviderError("Malformed CoinGecko /simple/price payload")

        out: list[SimplePriceSnapshot] = []
        for coin_id, quote_map in payload.items():
            if not isinstance(quote_map, dict):
                continue
            dec_map = {
                curr.upper(): _opt_dec(val)
                for curr, val in quote_map.items()
                if _opt_dec(val) is not None
            }
            out.append(
                SimplePriceSnapshot(
                    coin_id=coin_id,
                    prices=dec_map,  # type: ignore[arg-type]
                    source=self.name,
                    data_status="delayed",
                    observed_at=received_at,
                    received_at=received_at,
                )
            )
        await self.cache.set(cache_key, out, ttl_seconds=60.0)
        return out

    async def get_market_caps(
        self,
        vs_currency: str = "inr",
        per_page: int = 50,
    ) -> list[CoinMetadata]:
        vs = vs_currency.strip().lower()
        cache_key = f"coingecko:markets:{vs}:{per_page}"
        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        payload, received_at = await self._request_json(
            "/coins/markets",
            params={"vs_currency": vs, "per_page": per_page},
        )
        if not isinstance(payload, list):
            raise ProviderError("Malformed CoinGecko /coins/markets payload")

        out: list[CoinMetadata] = []
        for row in payload:
            out.append(
                CoinMetadata(
                    id=str(row.get("id") or ""),
                    symbol=str(row.get("symbol") or "").upper(),
                    name=str(row.get("name") or ""),
                    image_url=row.get("image"),
                    market_cap_rank=row.get("market_cap_rank"),
                    market_cap=_opt_dec(row.get("market_cap")),
                    current_price=_opt_dec(row.get("current_price")),
                    vs_currency=vs.upper(),
                    price_change_percentage_24h=_opt_dec(row.get("price_change_percentage_24h")),
                    source=self.name,
                    data_status="delayed",
                    observed_at=received_at,
                    received_at=received_at,
                )
            )
        await self.cache.set(cache_key, out, ttl_seconds=300.0)
        return out
