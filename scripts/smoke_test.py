"""Smoke test script for the standalone market_data package."""

from __future__ import annotations

import asyncio
from pathlib import Path
import sys

# Ensure repository root is importable when running `python3 scripts/smoke_test.py`
REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from market_data import create_default_chain  # noqa: E402


async def main() -> None:
    chain = create_default_chain()

    print("=== We Trade market_data Smoke Test ===")

    status = await chain.get_market_status()
    print(
        f"\n[Market Status] exchange={status.exchange} is_open={status.is_open} "
        f"session={status.session} data_status={status.data_status} "
        f"as_of={status.as_of.isoformat()} source={chain.last_source}"
    )
    print(f"Message: {status.message}")

    quote = await chain.get_quote("RELIANCE", exchange="NSE")
    print(
        f"\n[Quote] {quote.symbol} ({quote.exchange}) price={quote.price} {quote.currency} "
        f"prev_close={quote.previous_close} change={quote.change} ({quote.change_percent}%) "
        f"data_status={quote.data_status} observed_at={quote.observed_at.isoformat()} "
        f"source={chain.last_source}"
    )

    bars = await chain.get_bars("RELIANCE", exchange="NSE", interval="1m", range_="1d")
    sample = bars[-20:]
    print(
        f"\n[1m Bars] total={len(bars)}, showing last {len(sample)} bars "
        f"(source={chain.last_source}, data_status={sample[0].data_status if sample else 'n/a'}):"
    )
    for bar in sample:
        print(
            f"  {bar.time.isoformat()} | O={bar.open} H={bar.high} L={bar.low} "
            f"C={bar.close} V={bar.volume}"
        )


if __name__ == "__main__":
    asyncio.run(main())
