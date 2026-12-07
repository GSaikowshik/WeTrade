"""Configuration and initial equity & crypto universe loaders for market_data."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
import json
import os
from pathlib import Path
from typing import Optional


@dataclass(frozen=True)
class UniverseAsset:
    symbol: str
    name: str
    exchange: str
    currency: str
    instrument_type: str
    demo_base_price: Decimal


@dataclass(frozen=True)
class CryptoUniverseAsset:
    symbol: str
    base_asset: str
    quote_currency: str
    name: str
    exchange: str
    demo_base_price: Decimal


@dataclass(frozen=True)
class MarketDataConfig:
    allow_demo: bool
    request_timeout_seconds: float
    max_retries: int
    rate_limit_per_sec: float
    coingecko_rate_limit_per_sec: float
    quote_cache_ttl_seconds: float
    intraday_bars_cache_ttl_seconds: float
    daily_bars_cache_ttl_seconds: float
    nse_unhealthy_cooldown_seconds: float
    geo_block_cooldown_seconds: float
    universe_file: Path
    crypto_universe_file: Path


def _parse_bool(value: Optional[str], default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def load_config() -> MarketDataConfig:
    pkg_dir = Path(__file__).resolve().parent
    default_universe = pkg_dir / "universe.json"
    default_crypto_universe = pkg_dir / "crypto_universe.json"
    universe_override = os.getenv("MARKET_DATA_UNIVERSE_FILE")
    crypto_override = os.getenv("MARKET_DATA_CRYPTO_UNIVERSE_FILE")

    return MarketDataConfig(
        allow_demo=_parse_bool(os.getenv("MARKET_DATA_ALLOW_DEMO"), default=False),
        request_timeout_seconds=float(os.getenv("MARKET_DATA_TIMEOUT_SECONDS", "10.0")),
        max_retries=int(os.getenv("MARKET_DATA_MAX_RETRIES", "2")),
        rate_limit_per_sec=float(os.getenv("MARKET_DATA_RATE_LIMIT_PER_SEC", "1.0")),
        coingecko_rate_limit_per_sec=float(
            os.getenv("MARKET_DATA_COINGECKO_RATE_LIMIT_PER_SEC", str(1.0 / 6.0))
        ),
        quote_cache_ttl_seconds=float(os.getenv("MARKET_DATA_QUOTE_TTL_SECONDS", "30.0")),
        intraday_bars_cache_ttl_seconds=float(
            os.getenv("MARKET_DATA_INTRADAY_BARS_TTL_SECONDS", "60.0")
        ),
        daily_bars_cache_ttl_seconds=float(
            os.getenv("MARKET_DATA_DAILY_BARS_TTL_SECONDS", "3600.0")
        ),
        nse_unhealthy_cooldown_seconds=float(
            os.getenv("MARKET_DATA_NSE_COOLDOWN_SECONDS", "300.0")
        ),
        geo_block_cooldown_seconds=float(
            os.getenv("MARKET_DATA_GEO_BLOCK_COOLDOWN_SECONDS", "600.0")
        ),
        universe_file=Path(universe_override) if universe_override else default_universe,
        crypto_universe_file=(
            Path(crypto_override) if crypto_override else default_crypto_universe
        ),
    )


def load_universe(universe_file: Optional[Path] = None) -> list[UniverseAsset]:
    path = universe_file or load_config().universe_file
    raw = json.loads(path.read_text(encoding="utf-8"))
    assets: list[UniverseAsset] = []
    for item in raw.get("assets", []):
        assets.append(
            UniverseAsset(
                symbol=str(item["symbol"]).strip().upper(),
                name=str(item["name"]).strip(),
                exchange=str(item.get("exchange", raw.get("default_exchange", "NSE"))).upper(),
                currency=str(item.get("currency", raw.get("default_currency", "INR"))).upper(),
                instrument_type=str(item.get("instrument_type", "EQUITY")).upper(),
                demo_base_price=Decimal(str(item["demo_base_price"])),
            )
        )
    return assets


def load_crypto_universe(
    crypto_universe_file: Optional[Path] = None,
) -> list[CryptoUniverseAsset]:
    path = crypto_universe_file or load_config().crypto_universe_file
    raw = json.loads(path.read_text(encoding="utf-8"))
    assets: list[CryptoUniverseAsset] = []
    for item in raw.get("assets", []):
        assets.append(
            CryptoUniverseAsset(
                symbol=str(item["symbol"]).strip().upper(),
                base_asset=str(item["base_asset"]).strip().upper(),
                quote_currency=str(
                    item.get("quote_currency", raw.get("default_quote_currency", "USDT"))
                )
                .strip()
                .upper(),
                name=str(item["name"]).strip(),
                exchange=str(item.get("exchange", raw.get("default_exchange", "binance")))
                .strip()
                .lower(),
                demo_base_price=Decimal(str(item["demo_base_price"])),
            )
        )
    return assets
