"""Smoke test script for the crypto providers in `market_data`."""

from __future__ import annotations

import asyncio
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from market_data import create_crypto_chain  # noqa: E402


async def main() -> None:
    chain = create_crypto_chain()

    print("=== We Trade Crypto market_data Smoke Test ===")

    status = await chain.get_market_status()
    print(
        f"\n[Market Status] market={status.market} exchange={status.exchange} "
        f"is_open={status.is_open} session={status.session} data_status={status.data_status} "
        f"source={chain.last_source}"
    )

    quote = await chain.get_quote("BTC-USDT", exchange="binance")
    print(
        f"\n[Ticker] {quote.symbol} (exchange={quote.exchange}, quote_currency={quote.quote_currency}) "
        f"price={quote.price} bid={quote.bid} ask={quote.ask} "
        f"data_status={quote.data_status} observed_at={quote.observed_at.isoformat()} "
        f"source={chain.last_source}"
    )

    bars = await chain.get_bars("BTC-USDT", exchange="binance", interval="1m", range_="1d")
    sample = bars[-20:]
    print(
        f"\n[1m Bars] total={len(bars)}, showing last {len(sample)} bars "
        f"(exchange={sample[0].exchange if sample else 'n/a'}, "
        f"source={chain.last_source}, "
        f"latest_status={sample[-1].data_status if sample else 'n/a'}):"
    )
    for bar in sample:
        print(
            f"  {bar.time.isoformat()} | O={bar.open} H={bar.high} L={bar.low} "
            f"C={bar.close} V={bar.volume} closed={bar.is_closed} status={bar.data_status}"
        )


if __name__ == "__main__":
    asyncio.run(main())
