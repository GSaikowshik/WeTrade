"""Provider adapters for market_data."""

from market_data.providers.binance import BinanceProvider, BinanceStream
from market_data.providers.coinbase import CoinbaseProvider
from market_data.providers.coingecko import (
    CoinGeckoMetadataProvider,
    CoinMetadata,
    SimplePriceSnapshot,
)
from market_data.providers.demo import DemoProvider
from market_data.providers.kraken import KrakenProvider
from market_data.providers.nse import NseProvider
from market_data.providers.yahoo import YahooProvider

__all__ = [
    "BinanceProvider",
    "BinanceStream",
    "CoinbaseProvider",
    "CoinGeckoMetadataProvider",
    "CoinMetadata",
    "DemoProvider",
    "KrakenProvider",
    "NseProvider",
    "SimplePriceSnapshot",
    "YahooProvider",
]
