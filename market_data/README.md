# We Trade — `market_data` Package

Standalone Python 3.11+ market-data adapter package for **We Trade**. Provides typed, Decimal-safe, async market data fetching for Indian equities and indices (`NSE` / `BSE`) without requiring API keys or accounts.

---

## Usage

```python
import asyncio
from market_data import create_default_chain

async def main() -> None:
    chain = create_default_chain()

    status = await chain.get_market_status()
    quote = await chain.get_quote("RELIANCE", exchange="NSE")
    bars = await chain.get_bars("RELIANCE", exchange="NSE", interval="1m", range_="1d")
    matches = await chain.search("reliance")

    print(f"Status: {status.session} (source={status.source})")
    print(f"{quote.symbol}: ₹{quote.price} [{quote.data_status}] via {chain.last_source}")
    print(f"Fetched {len(bars)} bars; latest close={bars[-1].close}")
    print(f"Search hits: {[m.symbol for m in matches[:3]]}")

asyncio.run(main())
```

### Crypto Market Data (`create_crypto_chain`)

```python
import asyncio
from market_data import create_crypto_chain, CoinGeckoMetadataProvider

async def main() -> None:
    crypto = create_crypto_chain()  # Binance -> Coinbase -> Kraken
    ticker = await crypto.get_quote("BTC-USDT")
    bars = await crypto.get_bars("BTC-USDT", interval="1m", range_="1d")
    print(ticker.symbol, ticker.quote_currency, ticker.price, ticker.exchange, ticker.data_status)

    # Metadata only (names, logos, market caps, approx INR display) — never for execution
    cg = CoinGeckoMetadataProvider()
    caps = await cg.get_market_caps(vs_currency="inr", per_page=5)
    print(caps[0].name, caps[0].market_cap, caps[0].data_status)

asyncio.run(main())
```

### Importing from FastAPI

Install editable from the repository root (`pip install -e ./market_data`) or add the workspace root to `PYTHONPATH`:

```python
from market_data import ProviderChain, YahooProvider, NseProvider, MarketDataUnavailable
```

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `MARKET_DATA_ALLOW_DEMO` | `false` | Set to `true` (dev only) to include `DemoProvider` at the end of `create_default_chain()`. |
| `MARKET_DATA_TIMEOUT_SECONDS` | `10.0` | HTTP request timeout in seconds. |
| `MARKET_DATA_MAX_RETRIES` | `2` | Maximum retries on transient HTTP `429`/`5xx` or network errors (exponential backoff). |
| `MARKET_DATA_RATE_LIMIT_PER_SEC` | `1.0` | Maximum upstream HTTP requests per second per provider. |
| `MARKET_DATA_QUOTE_TTL_SECONDS` | `30.0` | In-memory cache TTL for quotes and market status. |
| `MARKET_DATA_INTRADAY_BARS_TTL_SECONDS` | `60.0` | In-memory cache TTL for intraday bars (`1m`, `5m`, `15m`, `30m`, `60m`). |
| `MARKET_DATA_DAILY_BARS_TTL_SECONDS` | `3600.0` | In-memory cache TTL for daily (`1d`) bars. |
| `MARKET_DATA_NSE_COOLDOWN_SECONDS` | `300.0` | Cooldown window before retrying `NseProvider` after a `401`/`403`/bot block. |
| `MARKET_DATA_UNIVERSE_FILE` | `market_data/universe.json` | Optional override path for the initial 10-stock NSE universe config. |
| `MARKET_DATA_CRYPTO_UNIVERSE_FILE` | `market_data/crypto_universe.json` | Optional override path for the initial 7-pair crypto universe config. |
| `MARKET_DATA_COINGECKO_RATE_LIMIT_PER_SEC` | `0.1667` (1 req / 6s) | Strict rate limit for `CoinGeckoMetadataProvider`. |
| `MARKET_DATA_GEO_BLOCK_COOLDOWN_SECONDS` | `600.0` | Cooldown window on HTTP `451`/`403` geo/region blocks. |

---

## Known Limitations & Design Guarantees

- **Strict `Decimal` Prices:** Every price, change, and OHLC field uses `decimal.Decimal` (never `float`).
- **UTC Timestamps:** All `observed_at`, `received_at`, `Bar.time`, and `MarketStatus.as_of` values are timezone-aware UTC.
- **Market Hours Awareness:** NSE cash hours (`09:15–15:30 IST`, Mon–Fri) are enforced. Outside market hours, quotes are labelled `"historical"`, never `"live"`. Inside market hours, unofficial quotes default to `"delayed"`.
- **Yahoo Lookback Limits:** `1m` is capped at ~7 days, `5m`/`15m`/`30m` at ~60 days, and `60m` at ~730 days. Requests beyond these limits fail fast with `InvalidRequestError`.
- **NSE Cloud IP Blocking:** NSE India uses Akamai Bot Manager and frequently returns `403` or `302` redirects on datacenter/cloud IPs. `NseProvider` automatically marks itself unhealthy for 5 minutes so `ProviderChain` falls through cleanly.
- **No Price Fabrication:** Outside `DemoProvider` (`MARKET_DATA_ALLOW_DEMO=true`), prices are never invented or interpolated. When all providers fail, `MarketDataUnavailable` is raised.

---

## Source Terms Warning

> **Important:** Both Yahoo Finance chart/search endpoints and NSE India public website APIs are **unofficial, undocumented endpoints** without SLA or commercial redistribution licenses. They are intended solely for personal educational prototyping in **We Trade** and may rate-limit, throttle, change schema, or block requests without notice. Before commercial deployment, replace them with an authorized exchange data vendor.
