"""Standalone We Trade market_data package (equities & crypto)."""

from __future__ import annotations

from typing import Optional

from market_data.base import (
    AssetInfo,
    Bar,
    CRYPTO_INTERVALS,
    DataStatus,
    Interval,
    MarketDataProvider,
    MarketStatus,
    ProviderChain,
    Quote,
    SUPPORTED_INTERVALS,
    classify_crypto_ticker_status,
    parse_crypto_pair,
)
from market_data.cache import TTLCache
from market_data.config import (
    CryptoUniverseAsset,
    MarketDataConfig,
    UniverseAsset,
    load_config,
    load_crypto_universe,
    load_universe,
)
from market_data.exceptions import (
    InvalidRequestError,
    MarketDataError,
    MarketDataUnavailable,
    ProviderBlockedError,
    ProviderError,
    ProviderRateLimitError,
)
from market_data.providers import (
    BinanceProvider,
    BinanceStream,
    CoinGeckoMetadataProvider,
    CoinMetadata,
    CoinbaseProvider,
    DemoProvider,
    KrakenProvider,
    NseProvider,
    SimplePriceSnapshot,
    YahooProvider,
)


def create_default_chain(config: Optional[MarketDataConfig] = None) -> ProviderChain:
    """
    Creates the default equity ProviderChain:
    YahooProvider -> NseProvider -> (optional DemoProvider when MARKET_DATA_ALLOW_DEMO=true).
    """
    cfg = config or load_config()
    shared_cache = TTLCache()
    providers: list[MarketDataProvider] = [
        YahooProvider(config=cfg, cache=shared_cache),
        NseProvider(config=cfg, cache=shared_cache),
    ]
    if cfg.allow_demo:
        providers.append(DemoProvider())
    return ProviderChain(providers)


def create_crypto_chain(config: Optional[MarketDataConfig] = None) -> ProviderChain:
    """
    Creates the default crypto ProviderChain:
    BinanceProvider -> CoinbaseProvider -> KrakenProvider -> (optional DemoProvider).
    CoinGeckoMetadataProvider is metadata-only and intentionally excluded.
    """
    cfg = config or load_config()
    shared_cache = TTLCache()
    providers: list[MarketDataProvider] = [
        BinanceProvider(config=cfg, cache=shared_cache),
        CoinbaseProvider(config=cfg, cache=shared_cache),
        KrakenProvider(config=cfg, cache=shared_cache),
    ]
    if cfg.allow_demo:
        providers.append(DemoProvider())
    return ProviderChain(providers)


__all__ = [
    "AssetInfo",
    "Bar",
    "BinanceProvider",
    "BinanceStream",
    "CRYPTO_INTERVALS",
    "CoinGeckoMetadataProvider",
    "CoinMetadata",
    "CoinbaseProvider",
    "CryptoUniverseAsset",
    "DataStatus",
    "DemoProvider",
    "Interval",
    "InvalidRequestError",
    "KrakenProvider",
    "MarketDataConfig",
    "MarketDataError",
    "MarketDataProvider",
    "MarketDataUnavailable",
    "MarketStatus",
    "NseProvider",
    "ProviderBlockedError",
    "ProviderChain",
    "ProviderError",
    "ProviderRateLimitError",
    "Quote",
    "SUPPORTED_INTERVALS",
    "SimplePriceSnapshot",
    "TTLCache",
    "UniverseAsset",
    "YahooProvider",
    "classify_crypto_ticker_status",
    "create_crypto_chain",
    "create_default_chain",
    "load_config",
    "load_crypto_universe",
    "load_universe",
    "parse_crypto_pair",
]
