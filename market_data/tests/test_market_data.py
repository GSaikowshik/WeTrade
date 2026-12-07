"""Unit tests for the standalone market_data package using recorded JSON fixtures."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
import json
from pathlib import Path
import sys
from typing import Any

import httpx
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from market_data import (  # noqa: E402
    DemoProvider,
    InvalidRequestError,
    MarketDataUnavailable,
    NseProvider,
    ProviderChain,
    TTLCache,
    YahooProvider,
    create_default_chain,
    load_config,
    load_universe,
)
from market_data.http_client import ResilientHttpClient  # noqa: E402
from market_data.market_hours import is_nse_market_open  # noqa: E402
from market_data.providers.yahoo import to_yahoo_symbol, validate_yahoo_interval_and_range  # noqa: E402
from market_data.tests.fixtures import (  # noqa: E402
    NSE_MARKET_STATUS,
    NSE_QUOTE_EQUITY_RELIANCE,
    NSE_STOCK_INDICES_NIFTY50,
    YAHOO_CHART_RELIANCE_1M,
    YAHOO_SEARCH_RELIANCE,
)


def _make_mock_yahoo(
    handler,
    clock=None,
    now_fn=None,
    cache=None,
) -> YahooProvider:
    transport = httpx.MockTransport(handler)
    async_client = httpx.AsyncClient(transport=transport)
    cfg = load_config()
    monotonic = clock or (lambda: 1000.0)
    http = ResilientHttpClient(
        source_name="yahoo_finance",
        timeout_seconds=10.0,
        max_retries=2,
        rate_limit_per_sec=1000.0,
        backoff_base_seconds=0.0,
        client=async_client,
        clock=monotonic,
        sleeper=lambda _: _noop(),
    )
    return YahooProvider(
        config=cfg,
        http_client=http,
        cache=cache or TTLCache(clock=monotonic),
        clock=monotonic,
        now_fn=now_fn or (lambda: datetime(2026, 12, 7, 6, 0, 0, tzinfo=timezone.utc)),
    )


async def _noop():
    return None


@pytest.mark.asyncio
async def test_yahoo_null_candles_skipped_and_decimal_types():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=YAHOO_CHART_RELIANCE_1M)

    # 2026-12-07 06:00 UTC == 11:30 IST (market open)
    now_open = datetime(2026, 12, 7, 6, 0, 0, tzinfo=timezone.utc)
    provider = _make_mock_yahoo(handler, now_fn=lambda: now_open)

    bars = await provider.get_bars("RELIANCE", exchange="NSE", interval="1m", range_="1d")
    # 4 timestamps, 2 contain nulls (idx 1 open/close=None, idx 3 high=None) -> 2 valid bars
    assert len(bars) == 2
    for bar in bars:
        assert isinstance(bar.open, Decimal)
        assert isinstance(bar.high, Decimal)
        assert isinstance(bar.low, Decimal)
        assert isinstance(bar.close, Decimal)
        assert not isinstance(bar.open, float)
        assert bar.time.tzinfo == timezone.utc
        assert bar.observed_at.tzinfo == timezone.utc
        assert bar.received_at.tzinfo == timezone.utc
        assert bar.source == "yahoo_finance"
        assert bar.data_status == "historical"

    # idx 2 had volume=None -> coerced to 0
    assert bars[1].volume == 0


@pytest.mark.asyncio
async def test_yahoo_quote_decimal_and_market_hours_status():
    # Regular market time in fixture: 1796638103 (2026-12-07 10:08:23 UTC = 15:38:23 IST -> after close!)
    # Check quote received outside market hours vs inside market hours
    outside_now = datetime(2026, 12, 7, 11, 0, 0, tzinfo=timezone.utc)  # 16:30 IST (closed)
    assert is_nse_market_open(outside_now) is False

    def handler_closed(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=YAHOO_CHART_RELIANCE_1M)

    provider_closed = _make_mock_yahoo(handler_closed, now_fn=lambda: outside_now)
    quote_closed = await provider_closed.get_quote("RELIANCE", exchange="NSE")

    assert isinstance(quote_closed.price, Decimal)
    assert quote_closed.price == Decimal("1339.0")
    assert isinstance(quote_closed.previous_close, Decimal)
    assert isinstance(quote_closed.change, Decimal)
    assert isinstance(quote_closed.change_percent, Decimal)
    assert quote_closed.observed_at.tzinfo == timezone.utc
    assert quote_closed.data_status == "historical"

    # Now simulate inside NSE hours (11:30 IST = 06:00 UTC) with matching observed time
    open_now = datetime(2026, 12, 7, 6, 0, 0, tzinfo=timezone.utc)
    assert is_nse_market_open(open_now) is True
    open_fixture = json.loads(json.dumps(YAHOO_CHART_RELIANCE_1M))
    open_fixture["chart"]["result"][0]["meta"]["regularMarketTime"] = int(open_now.timestamp())

    provider_open = _make_mock_yahoo(
        lambda _: httpx.Response(200, json=open_fixture),
        now_fn=lambda: open_now,
    )
    quote_open = await provider_open.get_quote("RELIANCE", exchange="NSE")
    assert quote_open.data_status == "delayed"


@pytest.mark.asyncio
async def test_yahoo_host_fallback_and_search():
    seen_hosts: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_hosts.append(request.url.host)
        if request.url.path.startswith("/v1/finance/search"):
            return httpx.Response(200, json=YAHOO_SEARCH_RELIANCE)
        if request.url.host == "query1.finance.yahoo.com":
            return httpx.Response(503, text="Upstream busy")
        return httpx.Response(200, json=YAHOO_CHART_RELIANCE_1M)

    provider = _make_mock_yahoo(handler)
    quote = await provider.get_quote("RELIANCE", exchange="NSE")
    assert quote.symbol == "RELIANCE"
    assert "query1.finance.yahoo.com" in seen_hosts
    assert "query2.finance.yahoo.com" in seen_hosts

    hits = await provider.search("reliance")
    assert len(hits) == 2
    assert hits[0].exchange == "NSE"
    assert hits[1].exchange == "BSE"
    assert to_yahoo_symbol("^NSEI") == "^NSEI"
    assert to_yahoo_symbol("RELIANCE", "BSE") == "RELIANCE.BO"


def test_yahoo_interval_and_range_limits():
    # Valid combinations
    validate_yahoo_interval_and_range("1m", "1d")
    validate_yahoo_interval_and_range("1m", "7d")
    validate_yahoo_interval_and_range("5m", "1mo")
    validate_yahoo_interval_and_range("30m", "60d")
    validate_yahoo_interval_and_range("60m", "2y")
    validate_yahoo_interval_and_range("1d", "max")

    # Invalid interval
    with pytest.raises(InvalidRequestError):
        validate_yahoo_interval_and_range("2h", "1d")

    # Exceeds limits
    with pytest.raises(InvalidRequestError, match="7 days"):
        validate_yahoo_interval_and_range("1m", "1mo")
    with pytest.raises(InvalidRequestError, match="60 days"):
        validate_yahoo_interval_and_range("15m", "3mo")
    with pytest.raises(InvalidRequestError, match="730 days"):
        validate_yahoo_interval_and_range("60m", "5y")


@pytest.mark.asyncio
async def test_ttl_cache_durations():
    now_clock = {"t": 100.0}
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(200, json=YAHOO_CHART_RELIANCE_1M)

    provider = _make_mock_yahoo(handler, clock=lambda: now_clock["t"])

    # Quote TTL = 30s
    await provider.get_quote("RELIANCE")
    assert calls["n"] == 1
    now_clock["t"] = 129.0
    await provider.get_quote("RELIANCE")
    assert calls["n"] == 1  # cache hit
    now_clock["t"] = 131.0
    await provider.get_quote("RELIANCE")
    assert calls["n"] == 2  # expired

    # 1m bars TTL = 60s
    await provider.get_bars("RELIANCE", interval="1m", range_="1d")
    assert calls["n"] == 3
    now_clock["t"] = 189.0
    await provider.get_bars("RELIANCE", interval="1m", range_="1d")
    assert calls["n"] == 3  # cache hit
    now_clock["t"] = 192.0
    await provider.get_bars("RELIANCE", interval="1m", range_="1d")
    assert calls["n"] == 4  # expired

    # 1d bars TTL = 3600s
    await provider.get_bars("RELIANCE", interval="1d", range_="1mo")
    assert calls["n"] == 5
    now_clock["t"] = 3700.0
    await provider.get_bars("RELIANCE", interval="1d", range_="1mo")
    assert calls["n"] == 5  # still cached
    now_clock["t"] = 3800.0
    await provider.get_bars("RELIANCE", interval="1d", range_="1mo")
    assert calls["n"] == 6  # expired


@pytest.mark.asyncio
async def test_nse_timezone_conversion_and_block_cooldown():
    clock_state = {"t": 500.0}
    seen_paths: list[str] = []

    def handler_ok(request: httpx.Request) -> httpx.Response:
        seen_paths.append(request.url.path)
        if request.url.path == "/":
            return httpx.Response(200, text="<html>NSE</html>")
        if request.url.path == "/api/marketStatus":
            return httpx.Response(200, json=NSE_MARKET_STATUS)
        if request.url.path == "/api/quote-equity":
            return httpx.Response(200, json=NSE_QUOTE_EQUITY_RELIANCE)
        if request.url.path == "/api/equity-stockIndices":
            return httpx.Response(200, json=NSE_STOCK_INDICES_NIFTY50)
        return httpx.Response(404)

    open_now = datetime(2026, 12, 7, 6, 0, 0, tzinfo=timezone.utc)  # 11:30 IST
    nse_ok = NseProvider(
        client=httpx.AsyncClient(transport=httpx.MockTransport(handler_ok)),
        clock=lambda: clock_state["t"],
        now_fn=lambda: open_now,
    )
    # Remove real rate sleep delay in tests
    nse_ok._rate_limiter.min_interval = 0.0

    quote = await nse_ok.get_quote("RELIANCE", exchange="NSE")
    assert isinstance(quote.price, Decimal)
    assert quote.price == Decimal("1340.50")
    assert quote.source == "nse_india"
    # "07-Dec-2026 11:29:50" IST == 05:59:50 UTC
    assert quote.observed_at == datetime(2026, 12, 7, 5, 59, 50, tzinfo=timezone.utc)
    assert quote.data_status == "live"  # 10s old inside open market hours -> proves freshness

    status = await nse_ok.get_market_status()
    assert status.is_open is True
    assert status.as_of == datetime(2026, 12, 7, 6, 0, 0, tzinfo=timezone.utc)

    hits = await nse_ok.search("reliance")
    assert len(hits) == 1
    assert hits[0].symbol == "RELIANCE"

    # Now test 403 block triggers 5-minute unhealthy cooldown
    block_calls = {"n": 0}

    def handler_blocked(request: httpx.Request) -> httpx.Response:
        block_calls["n"] += 1
        if request.url.path == "/":
            return httpx.Response(200, text="<html>NSE</html>")
        return httpx.Response(403, text="<html>Access Denied</html>")

    nse_blocked = NseProvider(
        client=httpx.AsyncClient(transport=httpx.MockTransport(handler_blocked)),
        clock=lambda: clock_state["t"],
    )
    nse_blocked._rate_limiter.min_interval = 0.0

    with pytest.raises(Exception):
        await nse_blocked.get_quote("RELIANCE")

    calls_after_block = block_calls["n"]
    assert nse_blocked._is_healthy() is False

    # While unhealthy (<300s), no additional HTTP calls should be sent
    with pytest.raises(Exception):
        await nse_blocked.get_quote("RELIANCE")
    assert block_calls["n"] == calls_after_block

    # After 300s cooldown expires, provider becomes healthy again
    clock_state["t"] += 301.0
    assert nse_blocked._is_healthy() is True


@pytest.mark.asyncio
async def test_provider_chain_fallthrough_and_all_fail():
    failing_yahoo = _make_mock_yahoo(lambda _: httpx.Response(500, text="Yahoo down"))

    def nse_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/":
            return httpx.Response(200, text="<html>NSE</html>")
        if request.url.path == "/api/quote-equity":
            return httpx.Response(200, json=NSE_QUOTE_EQUITY_RELIANCE)
        return httpx.Response(404)

    open_now = datetime(2026, 12, 7, 6, 0, 0, tzinfo=timezone.utc)
    working_nse = NseProvider(
        client=httpx.AsyncClient(transport=httpx.MockTransport(nse_handler)),
        now_fn=lambda: open_now,
    )
    working_nse._rate_limiter.min_interval = 0.0

    chain = ProviderChain([failing_yahoo, working_nse])
    quote = await chain.get_quote("RELIANCE", "NSE")
    assert quote.source == "nse_india"
    assert chain.last_source == "nse_india"
    assert len(chain.last_errors) == 1

    # When every provider fails, raise MarketDataUnavailable
    failing_nse = NseProvider(
        client=httpx.AsyncClient(
            transport=httpx.MockTransport(lambda _: httpx.Response(403, text="blocked"))
        )
    )
    failing_nse._rate_limiter.min_interval = 0.0
    dead_chain = ProviderChain([failing_yahoo, failing_nse])
    with pytest.raises(MarketDataUnavailable):
        await dead_chain.get_quote("RELIANCE", "NSE")


@pytest.mark.asyncio
async def test_demo_provider_labels_and_env_toggle(monkeypatch):
    universe = load_universe()
    assert len(universe) == 10
    assert {a.symbol for a in universe} == {
        "RELIANCE",
        "TCS",
        "HDFCBANK",
        "INFY",
        "ICICIBANK",
        "SBIN",
        "ITC",
        "LT",
        "BHARTIARTL",
        "HINDUNILVR",
    }

    demo = DemoProvider()
    quote = await demo.get_quote("RELIANCE", "NSE")
    bars = await demo.get_bars("RELIANCE", "NSE", interval="1m", range_="1d")
    status = await demo.get_market_status()
    hits = await demo.search("tcs")

    assert quote.data_status == "demo"
    assert quote.source == "demo_provider"
    assert isinstance(quote.price, Decimal)
    assert status.data_status == "demo"
    assert len(bars) > 0
    assert all(b.data_status == "demo" and isinstance(b.close, Decimal) for b in bars)
    assert all(h.data_status == "demo" for h in hits)

    monkeypatch.delenv("MARKET_DATA_ALLOW_DEMO", raising=False)
    chain_no_demo = create_default_chain()
    assert not any(isinstance(p, DemoProvider) for p in chain_no_demo.providers)

    monkeypatch.setenv("MARKET_DATA_ALLOW_DEMO", "true")
    chain_with_demo = create_default_chain()
    assert any(isinstance(p, DemoProvider) for p in chain_with_demo.providers)


@pytest.mark.asyncio
async def test_http_retry_backoff_and_rate_limiter():
    sleep_calls: list[float] = []
    attempts = {"n": 0}
    clock_state = {"t": 0.0}

    async def fake_sleep(seconds: float) -> None:
        sleep_calls.append(seconds)
        clock_state["t"] += seconds

    def failing_handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(503, text="Service Unavailable")

    http = ResilientHttpClient(
        source_name="test_source",
        timeout_seconds=10.0,
        max_retries=2,
        rate_limit_per_sec=1.0,
        backoff_base_seconds=0.5,
        client=httpx.AsyncClient(transport=httpx.MockTransport(failing_handler)),
        clock=lambda: clock_state["t"],
        sleeper=fake_sleep,
    )

    with pytest.raises(Exception):
        await http.get("https://example.com/test")

    # Initial attempt + 2 retries = 3 attempts; backoff 0.5s then 1.0s
    # Rate limiter also ensures >= 1.0s spacing between consecutive attempts
    assert attempts["n"] == 3
    assert 0.5 in sleep_calls
    assert 1.0 in sleep_calls

    # Weekend IST check (Sunday 2026-12-06 06:00 UTC = 11:30 IST) -> market closed
    sunday_utc = datetime(2026, 12, 6, 6, 0, 0, tzinfo=timezone.utc)
    assert is_nse_market_open(sunday_utc) is False


@pytest.mark.asyncio
async def test_yahoo_batch_spark_quotes_and_coalescing():
    calls = {"n": 0}

    def spark_handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        assert "/v8/finance/spark" in request.url.path
        return httpx.Response(
            200,
            json={
                "RELIANCE.NS": {
                    "symbol": "RELIANCE.NS",
                    "timestamp": [1796638103],
                    "fulldayPrice": 1339.0,
                    "fulldayChange": -2.6,
                    "fulldayChangePercent": -0.194,
                    "chartPreviousClose": 1341.6,
                    "close": [1339.0],
                },
                "TCS.NS": {
                    "symbol": "TCS.NS",
                    "timestamp": [1796638103],
                    "fulldayPrice": 2664.6,
                    "fulldayChange": 118.6,
                    "fulldayChangePercent": 4.658,
                    "chartPreviousClose": 2546.0,
                    "close": [2664.6],
                },
            },
        )

    provider = _make_mock_yahoo(spark_handler)
    quotes = await provider.get_quotes(["RELIANCE", "TCS"], exchange="NSE")
    assert calls["n"] == 1
    assert set(quotes.keys()) == {"RELIANCE", "TCS"}
    assert quotes["RELIANCE"].price == Decimal("1339.0000")
    assert quotes["TCS"].price == Decimal("2664.6000")

    # Second call within 30s hits cache without making any HTTP request
    quotes_cached = await provider.get_quotes(["RELIANCE", "TCS"], exchange="NSE")
    assert calls["n"] == 1
    assert quotes_cached["RELIANCE"].price == Decimal("1339.0000")
