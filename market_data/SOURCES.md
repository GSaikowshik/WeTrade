# Upstream Market Data Sources & Behavior

This document records the exact endpoints probed for `market_data`, observed live payloads from this environment, rate/lookback limits, and breakage risks.

---

## Equity Providers

### 1. Yahoo Finance (Primary: Quotes, Candles, Search)

| Endpoint | Purpose | Observed Behavior |
| :--- | :--- | :--- |
| `GET https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?interval={interval}&range={range}` | Equity/index quotes & OHLCV bars (`RELIANCE.NS`, `RELIANCE.BO`, `^NSEI`, `^NSEBANK`, `^BSESN`) | **HTTP 200 JSON**. Returns `chart.result[0].meta`, `timestamp[]` (epoch seconds), and `indicators.quote[0]` (`open`, `high`, `low`, `close`, `volume` arrays that may contain `null` elements). |
| `GET https://query1.finance.yahoo.com/v8/finance/spark?symbols=...&range=1d&interval=1d` | Multi-symbol batch quote refresh | **HTTP 200 JSON** keyed by Yahoo symbol (`fulldayPrice`, `fulldayChange`, `fulldayChangePercent`, `chartPreviousClose`, `timestamp`). |
| `GET https://query2.finance.yahoo.com/v8/finance/chart/{symbol}` | Fallback host for chart endpoint | **HTTP 200 JSON** with identical schema when `query1` is degraded. |
| `GET https://query2.finance.yahoo.com/v1/finance/search?q={query}` | Symbol / company name lookup | **HTTP 200 JSON** returning `quotes[]` with `symbol`, `exchange` (`NSI` for NSE, `BSE` for BSE), `shortname`, `longname`, and `quoteType`. |

### Limits & Risk
- **Intervals:** `1m` (~7d max), `5m`/`15m`/`30m` (~60d max), `60m` (~730d max), `1d` (multi-year).
- **Risk (High):** Unofficial endpoint; schema or IP throttling may change without notice.

### 2. NSE India Public Website API (Fallback: Quotes & Market Status)

| Endpoint | Purpose | Observed Behavior (Live Probe) |
| :--- | :--- | :--- |
| `GET https://www.nseindia.com` | Cookie jar warm-up | **HTTP 301** redirect to `https://www.nseindia.in/`, setting Akamai cookies. |
| `GET https://www.nseindia.in/api/marketStatus` | Exchange session status | **HTTP 200 JSON** returning `marketState[]` (`Capital Market`, `tradeDate` in IST). |
| `GET https://www.nseindia.in/api/quote-equity?symbol={SYMBOL}` | Equity quote | **HTTP 403 Access Denied** (`AkamaiGHost`) from datacenter/cloud IPs. |
| `GET https://www.nseindia.in/api/equity-stockIndices?index=NIFTY%2050` | Index price & constituents | **HTTP 302** redirect to `/not-found` when Akamai challenges the session. |

- **Resilience:** `NseProvider` enters a 5-minute unhealthy cooldown on blocks so `ProviderChain` falls through.

---

## Crypto Providers

### 3. Binance Public Spot API (Primary Crypto: Quotes, Candles, Filters, WebSocket)

| Endpoint | Purpose | Observed Behavior (Live Probe) |
| :--- | :--- | :--- |
| `GET https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=1000` | OHLCV klines (max 1000/call; page with `endTime`) | **HTTP 200 JSON** array of arrays `[openTime(ms), open, high, low, close, volume, closeTime(ms), ...]`. All prices/volumes are strings parsed via `Decimal(str)`. |
| `GET https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT` | Latest price | **HTTP 200 JSON** `{"symbol":"BTCUSDT","price":"..."}`. |
| `GET https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=BTCUSDT` | Best bid / ask | **HTTP 200 JSON** `{"symbol","bidPrice","bidQty","askPrice","askQty"}`. |
| `GET https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT` | 24h ticker + `closeTime` | **HTTP 200 JSON** with string prices, bid/ask, open/high/low, volume, `closeTime` (ms). |
| `GET https://data-api.binance.vision/api/v3/exchangeInfo` | Trading symbols & precision filters | **HTTP 200 JSON** with `symbols[]`, `status="TRADING"`, `PRICE_FILTER.tickSize`, `LOT_SIZE.stepSize`. |
| `GET https://api.binance.com/api/v3/...` | Fallback Binance REST host | **HTTP 200 JSON** locally; **HTTP 451** in restricted geo-regions (handled with 10-min cooldown). |
| `wss://stream.binance.com:9443/ws/{sym}@kline_1m` / `@bookTicker` | Optional live WebSocket streaming | Streams live kline & bookTicker updates; server disconnects every 24h (auto-reconnected by `BinanceStream`). |

- **Limits:** 1000 candles max per klines request; `REQUEST_WEIGHT` 6000/min. Honors `429`/`418` `Retry-After` and marks unhealthy for 10 min on `451`/`403`.
- **Risk (Medium):** `api.binance.com` geo-blocks US/restricted IPs (`451`); `data-api.binance.vision` is preferred for market data.

### 4. Coinbase Exchange Public API (Fallback Crypto: USD Pairs)

| Endpoint | Purpose | Observed Behavior (Live Probe) |
| :--- | :--- | :--- |
| `GET https://api.exchange.coinbase.com/products/{BASE}-USD/candles?granularity={sec}` | Candles (`60, 300, 900, 3600, 21600, 86400`; max 300/call) | **HTTP 200 JSON** newest-first rows `[time(s), low, high, open, close, volume]`. Does **not** support `30m` or `4h`. |
| `GET https://api.exchange.coinbase.com/products/{BASE}-USD/ticker` | Ticker (`price`, `bid`, `ask`, `volume`, ISO `time`) | **HTTP 200 JSON**. |
| `GET https://api.exchange.coinbase.com/products` | Online products & increments | **HTTP 200 JSON** (`base_currency`, `quote_currency`, `quote_increment`, `base_increment`). |

- **Limits & Currency Rule:** Max 300 candles per call (paged with ISO `start`/`end`); `BNB-USDT` is not listed (`BNB-USD` is online). USDT requests falling through to Coinbase map to `USD` pairs and explicitly return `quote_currency="USD"`.
- **Risk (Low–Medium):** Public rate limits apply (~10 req/s burst); `429` handled via `Retry-After`.

### 5. Kraken Public API (Fallback Crypto: USD Pairs, XBT/XDG Mapping)

| Endpoint | Purpose | Observed Behavior (Live Probe) |
| :--- | :--- | :--- |
| `GET https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval={min}` | OHLC (`1, 5, 15, 30, 60, 240, 1440`; ~720 candles) | **HTTP 200 JSON** `{"error":[], "result":{"XXBTZUSD": [[time(s), open, high, low, close, vwap, volume, count], ...], "last": ...}}`. |
| `GET https://api.kraken.com/0/public/Ticker?pair=XBTUSD` | Ticker snapshot (`a`, `b`, `c`, `v`, `l`, `h`, `o`) | **HTTP 200 JSON** (no per-trade timestamp in payload, so labelled `"delayed"`). |
| `GET https://api.kraken.com/0/public/AssetPairs` | Pair precision & asset aliases | **HTTP 200 JSON** (`XBT` = `BTC`, `XDG` = `DOGE`, `XXBTZUSD`, `XETHZUSD`, `XXDGZUSD`, `XXRPZUSD`). |

- **Limits & Risk:** Supports `30m` and `4h` (covering intervals Coinbase lacks). Result key differs from input `pair` (first non-`"last"` key).

### 6. CoinGecko Public API (Metadata Only — Excluded from `CryptoChain`)

| Endpoint | Purpose | Observed Behavior (Live Probe) |
| :--- | :--- | :--- |
| `GET https://api.coingecko.com/api/v3/coins/list` | Coin IDs & symbols | **HTTP 200 JSON**. |
| `GET https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,inr` | Approximate USD/INR display prices | **HTTP 200 JSON** (`{"bitcoin":{"usd":...,"inr":...}}`). |
| `GET https://api.coingecko.com/api/v3/coins/markets?vs_currency=inr&per_page=50` | Names, logos, market caps | **HTTP 200 JSON**. |

- **Limits & Risk (Strict):** Public tier allows roughly 5–15 calls/min; rate limiter is set to **1 call per 6 seconds**. Always `data_status="delayed"`; never used for order execution.

---

## Development Fallback

- **`DemoProvider`:** Deterministic seeded data from `universe.json` (10 NSE equities) and `crypto_universe.json` (7 crypto pairs, 24/7 candles). Enabled **only** when `MARKET_DATA_ALLOW_DEMO=true`; always tagged `data_status="demo"`.
