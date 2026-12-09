from datetime import datetime, timezone
from decimal import Decimal
from app.models import MarketInstrument


def test_markets_overview_returns_normalized_structure(client):
    resp = client.get("/api/v1/markets/overview")
    assert resp.status_code == 200
    data = resp.json()
    assert "ticker_indices" in data
    assert "indian_indices" in data
    assert "us_indices" in data
    assert "global_indices" in data
    assert "market_statuses" in data
    assert "NSE" in data["market_statuses"]
    assert "NASDAQ" in data["market_statuses"]
    assert len(data["ticker_indices"]) >= 10
    assert len(data["us_indices"]) >= 6
    assert len(data["global_indices"]) >= 8


def test_indices_filtering_and_categories(client):
    cat_resp = client.get("/api/v1/markets/indices/categories")
    assert cat_resp.status_code == 200
    cats = [c["category"] for c in cat_resp.json()]
    assert "Broad Market" in cats
    assert "Sectoral" in cats
    assert "International" in cats

    us_resp = client.get("/api/v1/markets/indices?market=US")
    assert us_resp.status_code == 200
    us_syms = {i["symbol"] for i in us_resp.json()}
    assert "SP500" in us_syms
    assert "NASDAQ100" in us_syms
    assert "CBOEVIX" in us_syms


def test_index_detail_and_honest_constituents(client):
    resp = client.get("/api/v1/markets/indices/NIFTY50")
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["instrument"]["symbol"] == "NIFTY50"
    assert payload["instrument"]["currency"] == "INR"
    # With MARKET_DATA_DISABLE_LIVE=true, quote must never be fabricated
    assert payload["instrument"]["data_type"] == "unavailable"
    assert payload["instrument"]["last_value"] is None

    const_resp = client.get("/api/v1/markets/indices/NIFTY50/constituents")
    assert const_resp.status_code == 200
    const_data = const_resp.json()
    assert const_data["available"] is False
    assert const_data["items"] == []


def test_stocks_discovery_pagination_and_detail(client):
    resp = client.get("/api/v1/markets/stocks?market=US&page=1&page_size=10")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 15
    assert len(data["items"]) == 10
    assert "Technology" in data["available_sectors"]

    in_resp = client.get("/api/v1/markets/stocks?market=IN&exchange=NSE")
    assert in_resp.status_code == 200
    in_items = in_resp.json()["items"]
    reliance = next((s for s in in_items if s["symbol"] == "RELIANCE"), None)
    assert reliance is not None
    assert reliance["is_tradable_virtual"] is True
    assert reliance["asset_id"] is not None

    detail_resp = client.get("/api/v1/markets/stocks/AAPL")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["instrument"]["exchange"] == "NASDAQ"
    assert detail_resp.json()["instrument"]["currency"] == "USD"


def test_global_search_and_movers_and_sectors(client, db_session):
    # Seed two real-looking quote rows in DB to verify mover sorting without fabricating on API
    aapl = db_session.query(MarketInstrument).filter(MarketInstrument.symbol == "AAPL").first()
    msft = db_session.query(MarketInstrument).filter(MarketInstrument.symbol == "MSFT").first()
    aapl.last_value = Decimal("225.50")
    aapl.absolute_change = Decimal("3.50")
    aapl.percentage_change = Decimal("1.58")
    aapl.data_type = "delayed"
    aapl.data_source = "yahoo_finance"
    aapl.last_updated_at = datetime.now(timezone.utc)

    msft.last_value = Decimal("410.00")
    msft.absolute_change = Decimal("-4.00")
    msft.percentage_change = Decimal("-0.97")
    msft.data_type = "delayed"
    msft.data_source = "yahoo_finance"
    msft.last_updated_at = datetime.now(timezone.utc)
    db_session.commit()

    movers_resp = client.get("/api/v1/markets/movers?market=US")
    assert movers_resp.status_code == 200
    movers = movers_resp.json()
    assert movers["gainers"][0]["symbol"] == "AAPL"
    assert movers["losers"][0]["symbol"] == "MSFT"
    assert movers["breadth"]["advancing"] >= 1
    assert movers["breadth"]["declining"] >= 1

    search_resp = client.get("/api/v1/markets/search?q=NIFTY")
    assert search_resp.status_code == 200
    assert len(search_resp.json()["indices"]) >= 3

    sec_resp = client.get("/api/v1/markets/sectors?market=IN")
    assert sec_resp.status_code == 200
    assert len(sec_resp.json()) >= 5


def test_instrument_watchlist_crud_and_auth(client, user_a_auth, user_b_auth):
    # Unauthenticated rejected
    assert client.get("/api/v1/markets/watchlist").status_code == 401

    idx = client.get("/api/v1/markets/indices/NIFTY50").json()["instrument"]
    inst_id = idx["instrument_id"]

    add_resp = client.post(
        "/api/v1/markets/watchlist",
        json={"instrument_id": inst_id},
        headers=user_a_auth,
    )
    assert add_resp.status_code == 201
    assert add_resp.json()["instrument"]["symbol"] == "NIFTY50"

    # User A sees it, User B does not
    list_a = client.get("/api/v1/markets/watchlist", headers=user_a_auth).json()
    list_b = client.get("/api/v1/markets/watchlist", headers=user_b_auth).json()
    assert len(list_a) == 1
    assert len(list_b) == 0

    del_resp = client.delete(f"/api/v1/markets/watchlist/{inst_id}", headers=user_a_auth)
    assert del_resp.status_code == 204
    assert client.get("/api/v1/markets/watchlist", headers=user_a_auth).json() == []


def test_markets_websocket_subscribe(client):
    with client.websocket_connect("/api/v1/markets/ws") as ws:
        ws.send_json({"action": "subscribe", "symbols": ["NIFTY50", "SP500"]})
        msg = ws.receive_json()
        assert msg["type"] == "quotes"
        syms = {item["symbol"] for item in msg["items"]}
        assert "NIFTY50" in syms
        assert "SP500" in syms
