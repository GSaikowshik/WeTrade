from unittest.mock import patch, AsyncMock
import pytest
import httpx
from app.services.crypto import validate_and_parse_price, SUPPORTED_CRYPTO_SYMBOLS

# --- Unit Tests for validate_and_parse_price ---

def test_validate_and_parse_price_valid():
    assert validate_and_parse_price("67420.50") == 67420.50
    assert validate_and_parse_price("0.0001") == 0.0001
    assert validate_and_parse_price(3250.75) == 3250.75

def test_validate_and_parse_price_invalid_and_non_finite():
    for bad_value in ["0", "0.0", "-15.5", "abc", "NaN", "Infinity", "-Infinity", "", None, []]:
        with pytest.raises(ValueError):
            validate_and_parse_price(bad_value)


# --- API Route Tests with Mocked Upstream Binance Calls ---

def test_get_crypto_ticker_success(client):
    mock_resp = httpx.Response(
        status_code=200,
        json={"symbol": "BTCUSDT", "price": "67500.25"},
        request=httpx.Request("GET", "https://data-api.binance.vision/api/v3/ticker/price")
    )

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.return_value = mock_resp
        response = client.get("/api/v1/crypto/ticker?symbol=BTCUSDT")

    assert response.status_code == 200
    data = response.json()
    assert data["symbol"] == "BTCUSDT"
    assert data["price"] == 67500.25
    assert data["quote_currency"] == "USDT"
    assert data["source"] == "binance_public_spot"
    assert "fetched_at" in data
    assert "T" in data["fetched_at"]


def test_get_crypto_tickers_all_concurrent(client):
    def fake_get(url, params=None):
        symbol = (params or {}).get("symbol", "BTCUSDT")
        prices = {
            "BTCUSDT": "67000.00",
            "ETHUSDT": "3500.50",
            "SOLUSDT": "180.25",
        }
        return httpx.Response(
            status_code=200,
            json={"symbol": symbol, "price": prices.get(symbol, "100.00")},
            request=httpx.Request("GET", url)
        )

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, side_effect=fake_get):
        response = client.get("/api/v1/crypto/tickers")

    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) == len(SUPPORTED_CRYPTO_SYMBOLS)
    symbols_returned = {item["symbol"] for item in data}
    assert symbols_returned == {"BTCUSDT", "ETHUSDT", "SOLUSDT"}
    for item in data:
        assert item["price"] > 0
        assert item["quote_currency"] == "USDT"
        assert item["source"] == "binance_public_spot"
        assert "fetched_at" in item


def test_get_crypto_ticker_unsupported_symbol(client):
    response = client.get("/api/v1/crypto/ticker?symbol=DOGEUSDT")
    assert response.status_code == 400
    err = response.json()
    assert "Unsupported cryptocurrency symbol 'DOGEUSDT'" in err["detail"]
    assert "BTCUSDT" in err["detail"]


def test_get_crypto_ticker_missing_symbol(client):
    response = client.get("/api/v1/crypto/ticker")
    assert response.status_code == 422  # FastAPI validation error


def test_get_crypto_ticker_upstream_timeout(client):
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, side_effect=httpx.TimeoutException("Timeout")):
        response = client.get("/api/v1/crypto/ticker?symbol=BTCUSDT")

    assert response.status_code == 504
    assert "timed out" in response.json()["detail"].lower()


def test_get_crypto_ticker_upstream_connection_error(client):
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, side_effect=httpx.RequestError("Connection refused")):
        response = client.get("/api/v1/crypto/ticker?symbol=BTCUSDT")

    assert response.status_code == 502
    assert "unable to connect" in response.json()["detail"].lower()


def test_get_crypto_ticker_upstream_http_error(client):
    mock_resp = httpx.Response(
        status_code=500,
        content=b"Internal Server Error",
        request=httpx.Request("GET", "https://data-api.binance.vision/api/v3/ticker/price")
    )
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_resp):
        response = client.get("/api/v1/crypto/ticker?symbol=BTCUSDT")

    assert response.status_code == 502
    assert "error status" in response.json()["detail"].lower()


def test_get_crypto_ticker_malformed_payload(client):
    mock_resp = httpx.Response(
        status_code=200,
        json={"symbol": "BTCUSDT", "price": "invalid_non_numeric"},
        request=httpx.Request("GET", "https://data-api.binance.vision/api/v3/ticker/price")
    )
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_resp):
        response = client.get("/api/v1/crypto/ticker?symbol=BTCUSDT")

    assert response.status_code == 502
    assert "invalid price value" in response.json()["detail"].lower()


def test_get_crypto_ticker_negative_price_rejected(client):
    mock_resp = httpx.Response(
        status_code=200,
        json={"symbol": "BTCUSDT", "price": "-100.50"},
        request=httpx.Request("GET", "https://data-api.binance.vision/api/v3/ticker/price")
    )
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_resp):
        response = client.get("/api/v1/crypto/ticker?symbol=BTCUSDT")

    assert response.status_code == 502
    assert "invalid price value" in response.json()["detail"].lower()


def test_crypto_market_data_sync_endpoints(client):
    from datetime import datetime, timezone
    from decimal import Decimal
    from market_data.base import Bar as MarketBar, MarketDataProvider, MarketStatus, ProviderChain, Quote as MarketQuote
    from app.services.crypto_market_sync import set_crypto_chain

    class FakeCryptoProvider(MarketDataProvider):
        name = "binance"

        async def search(self, query: str):
            return []

        async def get_quote(self, symbol: str, exchange: str = "binance") -> MarketQuote:
            now = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
            base = symbol.split("-")[0]
            return MarketQuote(
                symbol=symbol,
                exchange="binance",
                market="crypto",
                base_asset=base,
                quote_currency="USDT",
                currency="USDT",
                price=Decimal("47200.50"),
                bid=Decimal("47200.00"),
                ask=Decimal("47201.00"),
                change_percent=Decimal("2.85"),
                source="binance",
                data_status="live",
                observed_at=now,
                received_at=now,
            )

        async def get_quotes(self, symbols, exchange: str = "binance"):
            return {sym: await self.get_quote(sym, exchange) for sym in symbols}

        async def get_bars(self, symbol: str, exchange: str = "binance", interval: str = "1m", range_: str = "1d"):
            now = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
            return [
                MarketBar(
                    time=now,
                    open=Decimal("47100.00"),
                    high=Decimal("47250.00"),
                    low=Decimal("47080.00"),
                    close=Decimal("47200.50"),
                    volume=Decimal("12.3456"),
                    exchange="binance",
                    is_closed=True,
                    source="binance",
                    data_status="historical",
                    observed_at=now,
                    received_at=now,
                )
            ]

        async def get_market_status(self) -> MarketStatus:
            now = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
            return MarketStatus(
                exchange="binance",
                market="crypto",
                is_open=True,
                session="24_7",
                as_of=now,
                next_open=None,
                message="Cryptocurrency markets trade 24/7.",
                source="binance",
                data_status="live",
                observed_at=now,
                received_at=now,
            )

    set_crypto_chain(ProviderChain([FakeCryptoProvider()]))
    try:
        u_resp = client.get("/api/v1/crypto/universe")
        assert u_resp.status_code == 200
        universe = u_resp.json()
        assert len(universe) == 7
        assert {u["symbol"] for u in universe} >= {"BTC-USDT", "ETH-USDT", "BNB-USDT", "SOL-USDT"}
        assert universe[0]["quote_currency"] == "USDT"

        q_resp = client.get("/api/v1/crypto/quote?symbol=BTC-USDT")
        assert q_resp.status_code == 200
        assert q_resp.json()["exchange"] == "binance"
        assert q_resp.json()["price"] == 47200.50

        b_resp = client.get("/api/v1/crypto/bars?symbol=BTC-USDT&interval=1m")
        assert b_resp.status_code == 200
        bars = b_resp.json()
        assert len(bars) == 1
        assert bars[0]["exchange"] == "binance"
        assert bars[0]["is_closed"] is True

        ms_resp = client.get("/api/v1/crypto/market-status")
        assert ms_resp.status_code == 200
        assert ms_resp.json()["is_open"] is True
        assert ms_resp.json()["session"] == "24_7"
    finally:
        set_crypto_chain(None)


def test_crypto_buy_sell_wallet_isolation_and_reset(client):
    import uuid
    from datetime import datetime, timezone
    from decimal import Decimal
    from market_data.base import MarketDataProvider, MarketStatus, ProviderChain, Quote as MarketQuote
    from app.services.crypto_market_sync import set_crypto_chain

    class FakeTradingCryptoProvider(MarketDataProvider):
        name = "binance"

        async def search(self, query: str):
            return []

        async def get_quote(self, symbol: str, exchange: str = "binance") -> MarketQuote:
            now = datetime.now(timezone.utc)
            price = Decimal("0.0500") if symbol == "DOGE-USDT" else Decimal("47000.0000")
            return MarketQuote(
                symbol=symbol,
                base_asset=symbol.split("-")[0],
                quote_currency="USDT",
                exchange="binance",
                market="crypto",
                currency="USDT",
                price=price,
                bid=price,
                ask=price,
                previous_close=price,
                change=Decimal("0"),
                change_percent=Decimal("0"),
                high=price,
                low=price,
                volume=Decimal("1000"),
                source="binance",
                data_status="live",
                observed_at=now,
                received_at=now,
            )

        async def get_quotes(self, symbols, exchange: str = "binance"):
            return {sym: await self.get_quote(sym, exchange) for sym in symbols}

        async def get_bars(self, symbol: str, exchange: str = "binance", interval: str = "1m", range_: str = "1d"):
            return []

        async def get_market_status(self) -> MarketStatus:
            now = datetime.now(timezone.utc)
            return MarketStatus(
                exchange="binance",
                market="crypto",
                is_open=True,
                session="24_7",
                as_of=now,
                source="binance",
                data_status="live",
                observed_at=now,
                received_at=now,
            )

    set_crypto_chain(ProviderChain([FakeTradingCryptoProvider()]))
    try:
        email = f"crypto_trader_{uuid.uuid4().hex[:8]}@example.com"
        reg = client.post("/api/v1/auth/register", json={"email": email, "password": "password123"})
        assert reg.status_code == 201
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        # Universe provides DB asset_id for crypto pairs
        universe = client.get("/api/v1/crypto/universe").json()
        btc = next(item for item in universe if item["symbol"] == "BTC-USDT")
        assert btc["asset_id"] is not None

        # Default equity /assets endpoint excludes crypto
        eq_assets = client.get("/api/v1/assets").json()
        assert all(a["market"] != "crypto" for a in eq_assets)

        # Price is explicitly converted to INR using fx_rate_inr
        assert btc["quote_currency"] == "USDT"
        assert btc["price_inr"] > btc["price"]
        assert btc["fx_rate_inr"] > 0

        # Buy fractional 0.01 BTC-USDT from the unified ₹10,00,000 INR wallet
        buy_resp = client.post(
            "/api/v1/orders",
            json={
                "asset_id": btc["asset_id"],
                "side": "BUY",
                "order_type": "MARKET",
                "quantity": 0.01,
                "idempotency_key": str(uuid.uuid4()),
            },
            headers=headers,
        )
        assert buy_resp.status_code == 201
        buy_order = buy_resp.json()
        assert buy_order["status"] == "FILLED"
        assert buy_order["asset_market"] == "crypto"
        assert buy_order["quote_currency"] == "INR"
        assert float(buy_order["filled_quantity"]) == 0.01

        expected_notional = 0.01 * float(buy_order["average_fill_price"])
        expected_fee = float(buy_order["fees_paid"])

        # Same INR account balance is deducted and position appears in unified portfolio.positions
        port = client.get("/api/v1/portfolio", headers=headers).json()
        assert float(port["available_cash"]) == pytest.approx(
            1000000.0 - expected_notional - expected_fee, abs=0.05
        )
        assert len(port["positions"]) == 1
        assert port["positions"][0]["symbol"] == "BTC-USDT"
        assert port["positions"][0]["market"] == "crypto"
        assert port["positions"][0]["quote_currency"] == "INR"
        assert float(port["positions"][0]["quantity"]) == 0.01

        # Partial fractional sell 0.004 BTC-USDT credits INR cash back
        sell_resp = client.post(
            "/api/v1/orders",
            json={
                "asset_id": btc["asset_id"],
                "side": "SELL",
                "order_type": "MARKET",
                "quantity": 0.004,
                "idempotency_key": str(uuid.uuid4()),
            },
            headers=headers,
        )
        assert sell_resp.status_code == 201
        assert sell_resp.json()["status"] == "FILLED"

        port_after_sell = client.get("/api/v1/portfolio", headers=headers).json()
        assert float(port_after_sell["positions"][0]["quantity"]) == pytest.approx(0.006, abs=0.0001)

        # Unaffordable crypto buy (1.0 BTC > ₹10,00,000) rejected with INR message
        broke_resp = client.post(
            "/api/v1/orders",
            json={
                "asset_id": btc["asset_id"],
                "side": "BUY",
                "order_type": "MARKET",
                "quantity": 1.0,
            },
            headers=headers,
        )
        assert broke_resp.status_code == 201
        assert broke_resp.json()["status"] == "REJECTED"
        assert "₹" in broke_resp.json()["rejection_reason"]

        # All ledger entries are in INR
        ledger = client.get("/api/v1/ledger", headers=headers).json()
        assert any(e["currency"] == "INR" and e["entry_type"] == "ORDER_BUY" for e in ledger)
        assert any(e["currency"] == "INR" and e["entry_type"] == "ORDER_SELL" for e in ledger)

        # First reset restores ₹10,00,000 INR and blocks a second reset within 7 days
        reset_port = client.post("/api/v1/portfolio/reset", headers=headers).json()
        assert float(reset_port["available_cash"]) == 1000000.0
        assert len(reset_port["positions"]) == 0
        assert reset_port["can_reset"] is False

        second_reset = client.post("/api/v1/portfolio/reset", headers=headers)
        assert second_reset.status_code == 429
        assert "7 days" in second_reset.json()["detail"]
    finally:
        set_crypto_chain(None)

