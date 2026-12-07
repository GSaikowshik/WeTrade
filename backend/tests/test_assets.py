def test_list_and_search_assets(client, user_a_auth):
    resp = client.get("/api/v1/assets")
    assert resp.status_code == 200
    assets = resp.json()
    assert len(assets) >= 6
    symbols = [a["symbol"] for a in assets]
    assert "RELIANCE" in symbols
    assert "TCS" in symbols
    assert "INFY" in symbols

    # Search
    search_resp = client.get("/api/v1/assets?query=Reliance")
    assert search_resp.status_code == 200
    results = search_resp.json()
    assert len(results) == 1
    assert results[0]["symbol"] == "RELIANCE"

def test_asset_bars_and_quotes(client):
    assets_resp = client.get("/api/v1/assets")
    asset_id = assets_resp.json()[0]["id"]

    quotes_resp = client.get(f"/api/v1/assets/{asset_id}/quotes")
    assert quotes_resp.status_code == 200
    quotes = quotes_resp.json()
    assert len(quotes) >= 1
    assert quotes[0]["data_status"] == "demo"

    bars_resp = client.get(f"/api/v1/assets/{asset_id}/bars?interval=1D")
    assert bars_resp.status_code == 200
    bars = bars_resp.json()
    assert len(bars) >= 30

def test_watchlist_workflow(client, user_a_auth):
    assets_resp = client.get("/api/v1/assets")
    asset_id = assets_resp.json()[0]["id"]

    # Add to watchlist
    add_resp = client.post("/api/v1/watchlist", json={"asset_id": asset_id}, headers=user_a_auth)
    assert add_resp.status_code in [200, 201]

    # Verify in watchlist
    get_resp = client.get("/api/v1/watchlist", headers=user_a_auth)
    assert get_resp.status_code == 200
    items = get_resp.json()
    assert any(i["asset_id"] == asset_id for i in items)

    # Remove from watchlist
    del_resp = client.delete(f"/api/v1/watchlist/{asset_id}", headers=user_a_auth)
    assert del_resp.status_code == 204

    # Verify removed
    get_resp_after = client.get("/api/v1/watchlist", headers=user_a_auth)
    assert not any(i["asset_id"] == asset_id for i in get_resp_after.json())


def test_market_data_sync_endpoints_and_portfolio_reset(client, monkeypatch):
    import uuid
    from datetime import datetime, timezone
    from decimal import Decimal
    from market_data.base import Bar as MarketBar, MarketDataProvider, MarketStatus, ProviderChain, Quote as MarketQuote
    from app.services.market_data_sync import set_market_data_chain

    email = f"sync_reset_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post("/api/v1/auth/register", json={"email": email, "password": "password123"})
    assert reg.status_code == 201
    user_auth = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    class FakeLiveProvider(MarketDataProvider):
        name = "yahoo_finance"

        async def search(self, query: str):
            return []

        async def get_quote(self, symbol: str, exchange: str = "NSE") -> MarketQuote:
            now = datetime(2026, 12, 7, 10, 0, 0, tzinfo=timezone.utc)
            return MarketQuote(
                symbol=symbol,
                exchange=exchange,
                currency="INR",
                price=Decimal("1345.50"),
                previous_close=Decimal("1340.00"),
                change=Decimal("5.50"),
                change_percent=Decimal("0.41"),
                open=Decimal("1341.00"),
                high=Decimal("1350.00"),
                low=Decimal("1338.00"),
                volume=1250000,
                source=self.name,
                data_status="historical",
                observed_at=now,
                received_at=now,
            )

        async def get_bars(self, symbol: str, exchange: str = "NSE", interval: str = "1m", range_: str = "1d"):
            now = datetime(2026, 12, 7, 10, 0, 0, tzinfo=timezone.utc)
            return [
                MarketBar(
                    time=now,
                    open=Decimal("1341.00"),
                    high=Decimal("1350.00"),
                    low=Decimal("1338.00"),
                    close=Decimal("1345.50"),
                    volume=125000,
                    source=self.name,
                    data_status="historical",
                    observed_at=now,
                    received_at=now,
                )
            ]

        async def get_market_status(self) -> MarketStatus:
            now = datetime(2026, 12, 7, 10, 0, 0, tzinfo=timezone.utc)
            return MarketStatus(
                exchange="NSE",
                is_open=False,
                session="closed",
                as_of=now,
                next_open=None,
                message="NSE regular cash session closed.",
                source=self.name,
                data_status="historical",
                observed_at=now,
                received_at=now,
            )

    monkeypatch.setenv("MARKET_DATA_DISABLE_LIVE", "false")
    set_market_data_chain(ProviderChain([FakeLiveProvider()]))
    try:
        # 1. Market status endpoint
        ms_resp = client.get("/api/v1/assets/market-status")
        assert ms_resp.status_code == 200
        ms = ms_resp.json()
        assert ms["exchange"] == "NSE"
        assert ms["source"] == "yahoo_finance"

        # 2. Synced assets list (includes 10 universe symbols)
        assets_resp = client.get("/api/v1/assets")
        assert assets_resp.status_code == 200
        assets = assets_resp.json()
        assert len(assets) >= 10
        reliance = next(a for a in assets if a["symbol"] == "RELIANCE")
        assert float(reliance["current_price"]) == 1345.50
        assert reliance["data_status"] == "historical"

        # 3. 1m bars synced from market_data
        bars_resp = client.get(f"/api/v1/assets/{reliance['id']}/bars?interval=1m")
        assert bars_resp.status_code == 200
        bars = bars_resp.json()
        assert len(bars) == 1
        assert bars[0]["source"] == "yahoo_finance"
        assert bars[0]["close"] == 1345.50

        # 4. Buy 2 shares & reset paper portfolio
        buy_resp = client.post(
            "/api/v1/orders",
            json={
                "asset_id": reliance["id"],
                "side": "BUY",
                "order_type": "MARKET",
                "quantity": 2.0,
            },
            headers=user_auth,
        )
        assert buy_resp.status_code == 201
        assert buy_resp.json()["status"] == "FILLED"

        reset_resp = client.post("/api/v1/portfolio/reset", headers=user_auth)
        assert reset_resp.status_code == 200
        reset_data = reset_resp.json()
        assert float(reset_data["available_cash"]) == 1000000.0
        assert reset_data["positions"] == []
        assert reset_data["can_reset"] is False

        # Second reset within 7 days must be rejected
        cooldown_resp = client.post("/api/v1/portfolio/reset", headers=user_auth)
        assert cooldown_resp.status_code == 429
        assert "7 days" in cooldown_resp.json()["detail"]
    finally:
        set_market_data_chain(None)

