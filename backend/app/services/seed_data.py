from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
import random
import sys
from sqlalchemy.orm import Session
from app.config import settings
from app.models import Asset, Quote, Bar
from app.database import SessionLocal

_REPO_ROOT = Path(__file__).resolve().parents[3]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from market_data import load_crypto_universe, load_universe  # noqa: E402


def _build_demo_assets() -> list[dict]:
    assets = []
    for item in load_universe():
        base = item.demo_base_price
        assets.append(
            {
                "symbol": item.symbol,
                "name": item.name,
                "exchange": item.exchange,
                "market": "IN",
                "quote_currency": item.currency,
                "asset_type": item.instrument_type.lower(),
                "base_price": base,
                "change_24h": Decimal("0.00"),
                "high_24h": (base * Decimal("1.012")).quantize(Decimal("0.05")),
                "low_24h": (base * Decimal("0.988")).quantize(Decimal("0.05")),
                "volume_24h": Decimal("3500000.0"),
            }
        )
    return assets


def _build_crypto_assets() -> list[dict]:
    assets = []
    fx = Decimal(str(settings.DEFAULT_USD_INR_RATE))
    for item in load_crypto_universe():
        base = (item.demo_base_price * fx).quantize(Decimal("0.0001"))
        assets.append(
            {
                "symbol": item.symbol,
                "name": item.name,
                "exchange": item.exchange,
                "market": "crypto",
                "quote_currency": "INR",
                "asset_type": "crypto",
                "base_price": base,
                "change_24h": Decimal("0.00"),
                "high_24h": (base * Decimal("1.015")).quantize(Decimal("0.0001")),
                "low_24h": (base * Decimal("0.985")).quantize(Decimal("0.0001")),
                "volume_24h": Decimal("125000.0"),
            }
        )
    return assets


DEMO_ASSETS = _build_demo_assets()
CRYPTO_ASSETS = _build_crypto_assets()


def ensure_crypto_assets_seeded(db: Session) -> dict[str, Asset]:
    """Ensure all crypto universe pairs exist as INR-settled Asset rows in DB; returns symbol -> Asset."""
    now = datetime.now(timezone.utc)
    result: dict[str, Asset] = {}
    for item in CRYPTO_ASSETS:
        existing = db.query(Asset).filter(
            Asset.symbol == item["symbol"],
            Asset.exchange == item["exchange"],
        ).first()
        if existing:
            if existing.quote_currency != "INR":
                existing.quote_currency = "INR"
                existing.current_price = item["base_price"]
                existing.last_updated_at = now
            result[item["symbol"]] = existing
            continue
        asset = Asset(
            symbol=item["symbol"],
            name=item["name"],
            exchange=item["exchange"],
            market=item["market"],
            quote_currency=item["quote_currency"],
            asset_type=item["asset_type"],
            current_price=item["base_price"],
            change_24h=item["change_24h"],
            high_24h=item["high_24h"],
            low_24h=item["low_24h"],
            volume_24h=item["volume_24h"],
            data_status="demo",
            is_enabled=True,
            last_updated_at=now,
        )
        db.add(asset)
        db.flush()
        spread = (item["base_price"] * Decimal("0.0005")).quantize(Decimal("0.0001"))
        db.add(
            Quote(
                asset_id=asset.id,
                price=item["base_price"],
                bid=item["base_price"] - spread,
                ask=item["base_price"] + spread,
                source="demo_seed",
                data_status="demo",
                observed_at=now,
                received_at=now,
            )
        )
        result[item["symbol"]] = asset
    return result

def seed_demo_market_data(db: Session):
    now = datetime.now(timezone.utc)
    
    for item in DEMO_ASSETS:
        existing = db.query(Asset).filter(
            Asset.symbol == item["symbol"],
            Asset.exchange == item["exchange"]
        ).first()
        
        if existing:
            # Preserve live/historical synced quotes; only refresh demo fallback timestamps
            if existing.data_status == "demo":
                existing.current_price = item["base_price"]
                existing.last_updated_at = now
            asset = existing
        else:
            asset = Asset(
                symbol=item["symbol"],
                name=item["name"],
                exchange=item["exchange"],
                market=item["market"],
                quote_currency=item["quote_currency"],
                asset_type=item["asset_type"],
                current_price=item["base_price"],
                change_24h=item["change_24h"],
                high_24h=item["high_24h"],
                low_24h=item["low_24h"],
                volume_24h=item["volume_24h"],
                data_status="demo",
                is_enabled=True,
                last_updated_at=now,
            )
            db.add(asset)
            db.flush()

        # Seed latest quote
        spread = item["base_price"] * Decimal("0.0005")
        quote = Quote(
            asset_id=asset.id,
            price=item["base_price"],
            bid=item["base_price"] - spread,
            ask=item["base_price"] + spread,
            source="demo_seed",
            data_status="demo",
            observed_at=now,
            received_at=now,
        )
        db.add(quote)

        # Generate 30 daily bars if none exist
        bar_count = db.query(Bar).filter(Bar.asset_id == asset.id).count()
        if bar_count == 0:
            random.seed(hash(item["symbol"]))
            curr = float(item["base_price"])
            bars = []
            for d in range(30, 0, -1):
                bar_time = now - timedelta(days=d)
                delta_pct = random.uniform(-0.02, 0.025)
                open_p = curr * (1 + delta_pct)
                high_p = open_p * (1 + random.uniform(0.005, 0.02))
                low_p = open_p * (1 - random.uniform(0.005, 0.02))
                close_p = random.uniform(low_p, high_p)
                vol = random.uniform(1000000, 10000000)
                curr = close_p
                bars.append(
                    Bar(
                        asset_id=asset.id,
                        interval="1D",
                        open=Decimal(f"{open_p:.2f}"),
                        high=Decimal(f"{high_p:.2f}"),
                        low=Decimal(f"{low_p:.2f}"),
                        close=Decimal(f"{close_p:.2f}"),
                        volume=Decimal(f"{vol:.0f}"),
                        timestamp=bar_time,
                    )
                )
            # Add latest bar for today
            bars.append(
                Bar(
                    asset_id=asset.id,
                    interval="1D",
                    open=item["low_24h"],
                    high=item["high_24h"],
                    low=item["low_24h"],
                    close=item["base_price"],
                    volume=item["volume_24h"],
                    timestamp=now,
                )
            )
            db.add_all(bars)

    ensure_crypto_assets_seeded(db)
    db.commit()

if __name__ == "__main__":
    db = SessionLocal()
    try:
        seed_demo_market_data(db)
        print("Successfully seeded demo market data!")
    finally:
        db.close()

