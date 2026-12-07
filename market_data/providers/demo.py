"""Development-only deterministic seeded provider (always data_status='demo')."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import random
from typing import Callable, Optional

from market_data.base import (
    AssetInfo,
    Bar,
    Interval,
    MarketDataProvider,
    MarketStatus,
    Quote,
    SUPPORTED_INTERVALS,
)
from market_data.config import (
    CryptoUniverseAsset,
    UniverseAsset,
    load_crypto_universe,
    load_universe,
)
from market_data.exceptions import InvalidRequestError
from market_data.market_hours import ensure_utc, is_nse_market_open, next_nse_open_utc

_INTERVAL_MINUTES: dict[str, int] = {
    "1m": 1,
    "5m": 5,
    "15m": 15,
    "30m": 30,
    "60m": 60,
    "1h": 60,
    "4h": 240,
    "1d": 1440,
}


class DemoProvider(MarketDataProvider):
    """
    Deterministic offline seeded market data provider for development & testing.
    Supports both NSE equities and 24/7 crypto pairs (e.g. BTC-USDT, ETH-USDT).
    Every returned record strictly carries data_status='demo'.
    """

    name = "demo_provider"

    def __init__(
        self,
        universe: Optional[list[UniverseAsset]] = None,
        crypto_universe: Optional[list[CryptoUniverseAsset]] = None,
        now_fn: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ):
        self.universe = universe if universe is not None else load_universe()
        self.crypto_universe = (
            crypto_universe if crypto_universe is not None else load_crypto_universe()
        )
        self._equity_by_symbol = {a.symbol.upper(): a for a in self.universe}
        self._crypto_by_symbol = {a.symbol.upper(): a for a in self.crypto_universe}
        self._now_fn = now_fn

    def _resolve_crypto(self, symbol: str) -> Optional[CryptoUniverseAsset]:
        norm = symbol.strip().upper().replace("/", "-")
        if norm in self._crypto_by_symbol:
            return self._crypto_by_symbol[norm]
        compact = norm.replace("-", "")
        for asset in self.crypto_universe:
            if asset.symbol.replace("-", "") == compact:
                return asset
        return None

    def _resolve_equity(self, symbol: str, exchange: str) -> UniverseAsset:
        clean = symbol.strip().upper()
        if clean.endswith(".NS") or clean.endswith(".BO"):
            clean = clean[:-3]
        asset = self._equity_by_symbol.get(clean)
        if asset is None:
            raise InvalidRequestError(
                f"Symbol '{symbol}' is not in the configured demo universe."
            )
        if exchange.strip().upper() not in {asset.exchange, "NSE", "NSI"}:
            raise InvalidRequestError(
                f"Exchange '{exchange}' not supported for demo asset '{clean}'."
            )
        return asset

    def _generate_bars(
        self,
        symbol: str,
        exchange: str,
        base_price: Decimal,
        interval: Interval,
        count: int,
        now_utc: datetime,
        is_crypto: bool = False,
    ) -> list[Bar]:
        step_minutes = _INTERVAL_MINUTES[interval]
        rng = random.Random(f"{symbol}:{interval}")
        base = float(base_price)

        anchor = now_utc.replace(second=0, microsecond=0)
        bars: list[Bar] = []
        price = base * 0.985

        for idx in range(count, 0, -1):
            bar_time = anchor - timedelta(minutes=step_minutes * idx)
            pct_move = rng.uniform(-0.004, 0.0045)
            open_p = Decimal(f"{price:.2f}")
            close_val = max(0.01, price * (1.0 + pct_move))
            close_p = Decimal(f"{close_val:.2f}")
            wick_up = Decimal(f"{abs(rng.uniform(0.0005, 0.003)) * price:.2f}")
            wick_down = Decimal(f"{abs(rng.uniform(0.0005, 0.003)) * price:.2f}")
            high_p = max(open_p, close_p) + wick_up
            low_p = max(Decimal("0.01"), min(open_p, close_p) - wick_down)
            vol = Decimal(f"{rng.uniform(1.0, 250.0):.4f}") if is_crypto else rng.randint(5000, 120000)
            price = close_val

            bars.append(
                Bar(
                    time=bar_time,
                    open=open_p,
                    high=high_p,
                    low=low_p,
                    close=close_p,
                    volume=vol,
                    exchange=exchange,
                    is_closed=True,
                    source=self.name,
                    data_status="demo",
                    observed_at=bar_time,
                    received_at=now_utc,
                )
            )
        return bars

    async def search(self, query: str) -> list[AssetInfo]:
        clean = query.strip().upper()
        if not clean:
            raise InvalidRequestError("Search query cannot be empty.")
        now_utc = ensure_utc(self._now_fn())
        results: list[AssetInfo] = [
            AssetInfo(
                symbol=a.symbol,
                name=a.name,
                exchange=a.exchange,
                market="equity",
                quote_currency=a.currency,
                currency=a.currency,
                instrument_type=a.instrument_type,
                source=self.name,
                data_status="demo",
                observed_at=now_utc,
                received_at=now_utc,
            )
            for a in self.universe
            if clean in a.symbol.upper() or clean in a.name.upper()
        ]
        results.extend(
            AssetInfo(
                symbol=c.symbol,
                name=c.name,
                exchange=c.exchange,
                market="crypto",
                base_asset=c.base_asset,
                quote_currency=c.quote_currency,
                currency=c.quote_currency,
                instrument_type="CRYPTO",
                source=self.name,
                data_status="demo",
                observed_at=now_utc,
                received_at=now_utc,
            )
            for c in self.crypto_universe
            if clean in c.symbol.upper() or clean in c.name.upper() or clean in c.base_asset.upper()
        )
        return results

    async def get_quote(self, symbol: str, exchange: str = "NSE") -> Quote:
        now_utc = ensure_utc(self._now_fn())
        crypto_asset = self._resolve_crypto(symbol)
        if crypto_asset is not None:
            bars = self._generate_bars(
                symbol=crypto_asset.symbol,
                exchange=crypto_asset.exchange,
                base_price=crypto_asset.demo_base_price,
                interval="1m",
                count=20,
                now_utc=now_utc,
                is_crypto=True,
            )
            latest = bars[-1]
            prev_close = crypto_asset.demo_base_price
            change = latest.close - prev_close
            change_pct = ((change / prev_close) * Decimal("100")).quantize(Decimal("0.01"))
            return Quote(
                symbol=crypto_asset.symbol,
                exchange=crypto_asset.exchange,
                market="crypto",
                base_asset=crypto_asset.base_asset,
                quote_currency=crypto_asset.quote_currency,
                currency=crypto_asset.quote_currency,
                price=latest.close,
                previous_close=prev_close,
                change=change,
                change_percent=change_pct,
                open=bars[0].open,
                high=max(b.high for b in bars),
                low=min(b.low for b in bars),
                volume=sum((Decimal(str(b.volume)) for b in bars), Decimal("0")),
                source=self.name,
                data_status="demo",
                observed_at=latest.observed_at,
                received_at=now_utc,
            )

        asset = self._resolve_equity(symbol, exchange)
        bars = self._generate_bars(
            symbol=asset.symbol,
            exchange=asset.exchange,
            base_price=asset.demo_base_price,
            interval="1m",
            count=20,
            now_utc=now_utc,
            is_crypto=False,
        )
        latest = bars[-1]
        prev_close = asset.demo_base_price
        change = latest.close - prev_close
        change_pct = ((change / prev_close) * Decimal("100")).quantize(Decimal("0.01"))

        return Quote(
            symbol=asset.symbol,
            exchange=asset.exchange,
            market="equity",
            quote_currency=asset.currency,
            currency=asset.currency,
            price=latest.close,
            previous_close=prev_close,
            change=change,
            change_percent=change_pct,
            open=bars[0].open,
            high=max(b.high for b in bars),
            low=min(b.low for b in bars),
            volume=sum(int(b.volume) for b in bars),
            source=self.name,
            data_status="demo",
            observed_at=latest.observed_at,
            received_at=now_utc,
        )

    async def get_bars(
        self,
        symbol: str,
        exchange: str = "NSE",
        interval: Interval = "1m",
        range_: str = "1d",
    ) -> list[Bar]:
        if interval not in SUPPORTED_INTERVALS:
            raise InvalidRequestError(
                f"Unsupported interval '{interval}'. Supported intervals: {', '.join(SUPPORTED_INTERVALS)}."
            )
        now_utc = ensure_utc(self._now_fn())
        count = 30 if interval == "1d" else 60
        crypto_asset = self._resolve_crypto(symbol)
        if crypto_asset is not None:
            return self._generate_bars(
                symbol=crypto_asset.symbol,
                exchange=crypto_asset.exchange,
                base_price=crypto_asset.demo_base_price,
                interval=interval,
                count=count,
                now_utc=now_utc,
                is_crypto=True,
            )

        asset = self._resolve_equity(symbol, exchange)
        return self._generate_bars(
            symbol=asset.symbol,
            exchange=asset.exchange,
            base_price=asset.demo_base_price,
            interval=interval,
            count=count,
            now_utc=now_utc,
            is_crypto=False,
        )

    async def get_market_status(self, market: str = "equity") -> MarketStatus:
        now_utc = ensure_utc(self._now_fn())
        if market == "crypto":
            return MarketStatus(
                exchange="binance",
                market="crypto",
                is_open=True,
                session="24_7",
                as_of=now_utc,
                next_open=None,
                message="Simulated 24/7 demo crypto market status (development mode).",
                source=self.name,
                data_status="demo",
                observed_at=now_utc,
                received_at=now_utc,
            )
        is_open = is_nse_market_open(now_utc)
        return MarketStatus(
            exchange="NSE",
            market="equity",
            is_open=is_open,
            session="open" if is_open else "closed",
            as_of=now_utc,
            next_open=None if is_open else next_nse_open_utc(now_utc),
            message="Simulated demo market status (development mode).",
            source=self.name,
            data_status="demo",
            observed_at=now_utc,
            received_at=now_utc,
        )
