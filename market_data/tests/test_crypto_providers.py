"""Recorded/mocked JSON fixtures and pytest suite for crypto providers in `market_data`."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
from pathlib import Path
import sys

import httpx
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from market_data import (  # noqa: E402
    Bar,
    BinanceProvider,
    CoinGeckoMetadataProvider,
    CoinbaseProvider,
    DemoProvider,
    InvalidRequestError,
    KrakenProvider,
    MarketDataUnavailable,
    ProviderChain,
    TTLCache,
    create_crypto_chain,
    load_config,
    load_crypto_universe,
    parse_crypto_pair,
)
from market_data.http_client import ResilientHttpClient  # noqa: E402


def _noop():
    async def _coro():
        return None
    return _coro()


def _make_http(source_name: str, handler, clock=None, rate_per_sec: float = 1000.0) -> ResilientHttpClient:
    return ResilientHttpClient(
        source_name=source_name,
        timeout_seconds=10.0,
        max_retries=2,
        rate_limit_per_sec=rate_per_sec,
        backoff_base_seconds=0.0,
        client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        clock=clock or (lambda: 1000.0),
        sleeper=lambda _: _noop(),
    )


@pytest.mark.asyncio
async def test_binance_decimal_parsing_forming_candle_and_exchange_info():
    now_utc = datetime(2026, 12, 7, 12, 24, 5, tzinfo=timezone.utc)
    past_open_ms = int((now_utc - timedelta(minutes=2)).timestamp() * 1000)
    past_close_ms = int((now_utc - timedelta(minutes=1, seconds=1)).timestamp() * 1000)
    curr_open_ms = int((now_utc - timedelta(seconds=30)).timestamp() * 1000)
    future_close_ms = int((now_utc + timedelta(seconds=30)).timestamp() * 1000)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/v3/ticker/24hr":
            return httpx.Response(
                200,
                json={
                    "symbol": "BTCUSDT",
                    "priceChange": "2001.20000000",
                    "priceChangePercent": "4.408",
                    "prevClosePrice": "45394.62000000",
                    "lastPrice": "47395.81000000",
                    "bidPrice": "47395.81000000",
                    "askPrice": "47395.82000000",
                    "openPrice": "45394.61000000",
                    "highPrice": "48766.96000000",
                    "lowPrice": "45342.78000000",
                    "volume": "50612.12345678",
                    "closeTime": int((now_utc - timedelta(seconds=3)).timestamp() * 1000),
                },
            )
        if request.url.path == "/api/v3/klines":
            return httpx.Response(
                200,
                json=[
                    [
                        past_open_ms,
                        "47383.99000000",
                        "47400.00000000",
                        "47353.14000000",
                        "47378.11000000",
                        "12.41116000",
                        past_close_ms,
                        "587985.39892990",
                        2151,
                    ],
                    [
                        curr_open_ms,
                        "47378.11000000",
                        "47395.82000000",
                        "47378.11000000",
                        "47395.81000000",
                        "0.50307000",
                        future_close_ms,
                        "23838.04945900",
                        263,
                    ],
                ],
            )
        if request.url.path == "/api/v3/exchangeInfo":
            return httpx.Response(
                200,
                json={
                    "serverTime": int(now_utc.timestamp() * 1000),
                    "symbols": [
                        {
                            "symbol": "BTCUSDT",
                            "status": "TRADING",
                            "baseAsset": "BTC",
                            "quoteAsset": "USDT",
                            "filters": [
                                {"filterType": "PRICE_FILTER", "tickSize": "0.01000000"},
                                {"filterType": "LOT_SIZE", "stepSize": "0.00001000"},
                            ],
                        },
                        {
                            "symbol": "OLDCOINUSDT",
                            "status": "BREAK",
                            "baseAsset": "OLDCOIN",
                            "quoteAsset": "USDT",
                            "filters": [],
                        },
                    ],
                },
            )
        return httpx.Response(404)

    binance = BinanceProvider(
        http_client=_make_http("binance", handler),
        now_fn=lambda: now_utc,
    )

    quote = await binance.get_quote("BTC-USDT")
    assert isinstance(quote.price, Decimal)
    assert not isinstance(quote.price, float)
    assert quote.price == Decimal("47395.81000000")
    assert quote.bid == Decimal("47395.81000000")
    assert quote.ask == Decimal("47395.82000000")
    assert quote.quote_currency == "USDT"
    assert quote.base_asset == "BTC"
    assert quote.exchange == "binance"
    assert quote.market == "crypto"
    assert quote.data_status == "live"  # 3s <= 10s

    bars = await binance.get_bars("BTC-USDT", interval="1m", range_="1d")
    assert len(bars) == 2
    assert bars[0].is_closed is True
    assert bars[0].data_status == "historical"
    assert bars[0].volume == Decimal("12.41116000")
    assert bars[1].is_closed is False  # closeTime in future -> forming candle
    assert bars[1].exchange == "binance"

    hits = await binance.search("btc")
    assert len(hits) == 1
    assert hits[0].symbol == "BTC-USDT"
    assert hits[0].price_tick_size == Decimal("0.01000000")
    assert hits[0].qty_step_size == Decimal("0.00001000")
    assert hits[0].market == "crypto"


@pytest.mark.asyncio
async def test_crypto_live_vs_delayed_and_24_7_status():
    now_utc = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
    stale_close_ms = int((now_utc - timedelta(seconds=25)).timestamp() * 1000)

    def stale_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "symbol": "ETHUSDT",
                "lastPrice": "2350.10",
                "closeTime": stale_close_ms,
            },
        )

    binance = BinanceProvider(
        http_client=_make_http("binance", stale_handler),
        now_fn=lambda: now_utc,
    )
    quote = await binance.get_quote("ETH-USDT")
    assert quote.data_status == "delayed"  # 25s > 10s threshold

    # Crypto trades 24/7 even on Sunday outside NSE hours
    sunday_utc = datetime(2026, 12, 6, 3, 0, 0, tzinfo=timezone.utc)
    binance_sunday = BinanceProvider(now_fn=lambda: sunday_utc)
    status = await binance_sunday.get_market_status()
    assert status.is_open is True
    assert status.session == "24_7"
    assert status.market == "crypto"
    assert status.next_open is None


@pytest.mark.asyncio
async def test_coinbase_column_order_sorting_and_usd_currency():
    now_utc = datetime(2026, 12, 7, 12, 24, 10, tzinfo=timezone.utc)

    def handler(request: httpx.Request) -> httpx.Response:
        assert "BTC-USD" in request.url.path  # USDT mapped to USD, never conflated
        if request.url.path.endswith("/ticker"):
            return httpx.Response(
                200,
                json={
                    "price": "47361.34",
                    "bid": "47361.34",
                    "ask": "47361.35",
                    "volume": "28773.02232267",
                    "time": "2026-12-07T12:24:05.635265Z",
                },
            )
        if request.url.path.endswith("/candles"):
            # Newest-first, column order: [time(s), low, high, open, close, volume]
            t1 = int((now_utc - timedelta(minutes=3)).timestamp())
            t2 = int((now_utc - timedelta(minutes=2)).timestamp())
            return httpx.Response(
                200,
                json=[
                    [t2, 47361.59, 47420.01, 47405.14, 47365.74, 47.97229083],
                    [t1, 47358.36, 47392.12, 47365.28, 47364.60, 5.97088968],
                ],
            )
        return httpx.Response(404)

    coinbase = CoinbaseProvider(
        http_client=_make_http("coinbase", handler),
        now_fn=lambda: now_utc,
    )

    quote = await coinbase.get_quote("BTC-USDT")
    assert quote.symbol == "BTC-USD"
    assert quote.quote_currency == "USD"
    assert quote.currency == "USD"
    assert quote.exchange == "coinbase"
    assert quote.data_status == "live"  # ~4.4s <= 10s
    assert isinstance(quote.price, Decimal)

    bars = await coinbase.get_bars("BTC-USDT", interval="1m", range_="1h")
    assert len(bars) == 2
    assert bars[0].time < bars[1].time  # Sorted ascending
    assert bars[0].low == Decimal("47358.36")
    assert bars[0].high == Decimal("47392.12")
    assert bars[0].open == Decimal("47365.28")
    assert bars[0].close == Decimal("47364.6")
    assert bars[0].exchange == "coinbase"
    assert bars[0].data_status == "historical"


@pytest.mark.asyncio
async def test_kraken_pair_key_and_xbt_bidirectional_mapping():
    now_utc = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
    t1 = int((now_utc - timedelta(minutes=2)).timestamp())

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/0/public/Ticker":
            assert request.url.params["pair"] == "XBTUSD"
            return httpx.Response(
                200,
                json={
                    "error": [],
                    "result": {
                        "XXBTZUSD": {
                            "a": ["47360.30000", "1", "1.000"],
                            "b": ["47360.20000", "1", "1.000"],
                            "c": ["47361.50000", "0.00020000"],
                            "v": ["4544.31917320", "10701.73585534"],
                            "l": ["45846.10000", "45303.90000"],
                            "h": ["48736.60000", "48736.60000"],
                            "o": "46385.80000",
                        }
                    },
                },
            )
        if request.url.path == "/0/public/OHLC":
            assert request.url.params["pair"] == "XBTUSD"
            assert request.url.params["interval"] == "240"
            return httpx.Response(
                200,
                json={
                    "error": [],
                    "result": {
                        "XXBTZUSD": [
                            [t1, "46585.6", "46611.2", "46575.1", "46575.1", "46588.7", "0.62288393", 80]
                        ],
                        "last": t1,
                    },
                },
            )
        if request.url.path == "/0/public/AssetPairs":
            return httpx.Response(
                200,
                json={
                    "error": [],
                    "result": {
                        "XXBTZUSD": {
                            "base": "XXBT",
                            "quote": "ZUSD",
                            "tick_size": "0.1",
                            "ordermin": "0.00006",
                            "status": "online",
                        }
                    },
                },
            )
        return httpx.Response(404)

    kraken = KrakenProvider(
        http_client=_make_http("kraken", handler),
        now_fn=lambda: now_utc,
    )

    quote = await kraken.get_quote("BTC-USDT")
    assert quote.symbol == "BTC-USD"
    assert quote.base_asset == "BTC"
    assert quote.quote_currency == "USD"
    assert quote.price == Decimal("47361.50000")
    assert quote.exchange == "kraken"
    assert quote.data_status == "delayed"

    bars = await kraken.get_bars("BTC-USDT", interval="4h", range_="1d")
    assert len(bars) == 1
    assert bars[0].open == Decimal("46585.6")
    assert bars[0].volume == Decimal("0.62288393")
    assert bars[0].exchange == "kraken"

    hits = await kraken.search("XBT")
    assert len(hits) == 1
    assert hits[0].symbol == "BTC-USD"
    assert hits[0].base_asset == "BTC"


@pytest.mark.asyncio
async def test_429_retry_after_and_451_geo_block_and_chain_fallthrough():
    clock_state = {"t": 100.0}
    calls = {"binance": 0, "coinbase": 0}

    def binance_451(request: httpx.Request) -> httpx.Response:
        calls["binance"] += 1
        return httpx.Response(451, text="Service unavailable from restricted location")

    def coinbase_429_then_ok(request: httpx.Request) -> httpx.Response:
        calls["coinbase"] += 1
        if calls["coinbase"] == 1:
            return httpx.Response(429, headers={"Retry-After": "45"})
        return httpx.Response(
            200,
            json={
                "price": "47361.34",
                "bid": "47361.34",
                "ask": "47361.35",
                "time": "2026-12-07T12:00:00Z",
            },
        )

    now_utc = datetime(2026, 12, 7, 12, 0, 5, tzinfo=timezone.utc)
    binance = BinanceProvider(
        http_client=_make_http("binance", binance_451, clock=lambda: clock_state["t"]),
        clock=lambda: clock_state["t"],
        now_fn=lambda: now_utc,
    )
    coinbase = CoinbaseProvider(
        http_client=_make_http("coinbase", coinbase_429_then_ok, clock=lambda: clock_state["t"]),
        clock=lambda: clock_state["t"],
        now_fn=lambda: now_utc,
    )
    kraken = KrakenProvider(
        http_client=_make_http(
            "kraken",
            lambda _: httpx.Response(
                200,
                json={
                    "error": [],
                    "result": {
                        "XXBTZUSD": {
                            "a": ["47360.3", "1", "1"],
                            "b": ["47360.2", "1", "1"],
                            "c": ["47361.5", "0.1"],
                            "o": "46385.8",
                            "h": ["48000", "48000"],
                            "l": ["45000", "45000"],
                            "v": ["100", "200"],
                        }
                    },
                },
            ),
            clock=lambda: clock_state["t"],
        ),
        clock=lambda: clock_state["t"],
        now_fn=lambda: now_utc,
    )

    chain = ProviderChain([binance, coinbase, kraken])

    # 1. Binance 451 (10 min cooldown), Coinbase 429 (45s cooldown) -> Kraken answers!
    q1 = await chain.get_quote("BTC-USDT")
    assert q1.exchange == "kraken"
    assert q1.quote_currency == "USD"
    assert chain.last_source == "kraken"
    assert binance.health.is_healthy() is False
    assert coinbase.health.is_healthy() is False

    # 2. During Binance 10-min cooldown, Binance is not even hit over HTTP
    prev_binance_calls = calls["binance"]
    clock_state["t"] += 50.0  # Coinbase 45s Retry-After expired, Binance 600s still active!
    assert coinbase.health.is_healthy() is True
    assert binance.health.is_healthy() is False

    q2 = await chain.get_quote("ETH-USDT")
    assert calls["binance"] == prev_binance_calls
    assert q2.exchange == "coinbase"
    assert q2.quote_currency == "USD"

    # 3. After 600s, Binance becomes healthy again
    clock_state["t"] += 600.0
    assert binance.health.is_healthy() is True

    # 4. If all providers fail -> MarketDataUnavailable
    dead_chain = ProviderChain(
        [
            BinanceProvider(http_client=_make_http("binance", lambda _: httpx.Response(451))),
            CoinbaseProvider(http_client=_make_http("coinbase", lambda _: httpx.Response(500))),
        ]
    )
    with pytest.raises(MarketDataUnavailable):
        await dead_chain.get_quote("BTC-USDT")


@pytest.mark.asyncio
async def test_no_cross_exchange_mixing_and_interval_fallthrough():
    now_utc = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
    t1 = int((now_utc - timedelta(hours=4)).timestamp())

    # ProviderChain must reject a provider returning mixed exchanges inside get_bars
    class MixedProvider(BinanceProvider):
        async def get_bars(self, symbol: str, exchange: str = "binance", interval="1m", range_="1d"):
            return [
                Bar(
                    time=now_utc,
                    open=Decimal("100"),
                    high=Decimal("101"),
                    low=Decimal("99"),
                    close=Decimal("100"),
                    volume=Decimal("1"),
                    exchange="binance",
                    source="binance",
                    data_status="historical",
                    observed_at=now_utc,
                    received_at=now_utc,
                ),
                Bar(
                    time=now_utc,
                    open=Decimal("100"),
                    high=Decimal("101"),
                    low=Decimal("99"),
                    close=Decimal("100"),
                    volume=Decimal("1"),
                    exchange="coinbase",
                    source="coinbase",
                    data_status="historical",
                    observed_at=now_utc,
                    received_at=now_utc,
                ),
            ]

    kraken = KrakenProvider(
        http_client=_make_http(
            "kraken",
            lambda _: httpx.Response(
                200,
                json={
                    "error": [],
                    "result": {
                        "XXBTZUSD": [[t1, "47000", "47200", "46900", "47100", "47050", "5.5", 10]],
                        "last": t1,
                    },
                },
            ),
        ),
        now_fn=lambda: now_utc,
    )
    coinbase = CoinbaseProvider(now_fn=lambda: now_utc)

    # Coinbase does not support 4h -> chain falls through to Kraken cleanly
    chain = ProviderChain([MixedProvider(), coinbase, kraken])
    bars = await chain.get_bars("BTC-USDT", interval="4h", range_="1d")
    assert len(bars) == 1
    assert all(b.exchange == "kraken" for b in bars)
    assert chain.last_source == "kraken"

    with pytest.raises(InvalidRequestError):
        parse_crypto_pair("INVALID")


@pytest.mark.asyncio
async def test_coingecko_metadata_and_demo_crypto_universe(monkeypatch):
    now_utc = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)

    def cg_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/simple/price"):
            return httpx.Response(200, json={"bitcoin": {"usd": 47345, "inr": 4390079}})
        if request.url.path.endswith("/coins/markets"):
            return httpx.Response(
                200,
                json=[
                    {
                        "id": "bitcoin",
                        "symbol": "btc",
                        "name": "Bitcoin",
                        "image": "https://example.com/btc.png",
                        "market_cap_rank": 1,
                        "market_cap": 88328053751856,
                        "current_price": 4389721,
                        "price_change_percentage_24h": 4.15226,
                    }
                ],
            )
        return httpx.Response(404)

    cg = CoinGeckoMetadataProvider(
        http_client=_make_http("coingecko", cg_handler, rate_per_sec=1.0 / 6.0),
        now_fn=lambda: now_utc,
    )
    simple = await cg.get_simple_price(["bitcoin"], ["usd", "inr"])
    assert simple[0].data_status == "delayed"
    assert isinstance(simple[0].prices["INR"], Decimal)
    assert simple[0].prices["INR"] == Decimal("4390079")

    caps = await cg.get_market_caps(vs_currency="inr", per_page=10)
    assert caps[0].data_status == "delayed"
    assert isinstance(caps[0].market_cap, Decimal)

    # Universe config check (7 symbols)
    crypto_universe = load_crypto_universe()
    assert {c.symbol for c in crypto_universe} == {
        "BTC-USDT",
        "ETH-USDT",
        "BNB-USDT",
        "SOL-USDT",
        "XRP-USDT",
        "DOGE-USDT",
        "ADA-USDT",
    }

    # DemoProvider 24/7 crypto + toggle check
    demo = DemoProvider()
    q = await demo.get_quote("BTC-USDT")
    b = await demo.get_bars("ETH-USDT", interval="1m", range_="1d")
    s = await demo.get_market_status(market="crypto")
    assert q.data_status == "demo"
    assert q.market == "crypto"
    assert q.quote_currency == "USDT"
    assert isinstance(q.price, Decimal)
    assert all(x.data_status == "demo" and x.exchange == "binance" for x in b)
    assert s.is_open is True and s.session == "24_7" and s.data_status == "demo"

    monkeypatch.delenv("MARKET_DATA_ALLOW_DEMO", raising=False)
    assert not any(isinstance(p, DemoProvider) for p in create_crypto_chain().providers)

    monkeypatch.setenv("MARKET_DATA_ALLOW_DEMO", "true")
    assert any(isinstance(p, DemoProvider) for p in create_crypto_chain().providers)
