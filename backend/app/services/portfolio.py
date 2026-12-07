from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.config import settings
from app.models import Position, Account, Asset, Order, Execution, LedgerEntry, LedgerEntryType
from app.schemas import PositionOut, PortfolioSummaryOut

def round_money(val: Decimal, dp: int = 2) -> Decimal:
    quant = Decimal("0.0001") if dp >= 4 else Decimal("0.01")
    return val.quantize(quant, rounding=ROUND_HALF_UP)

def get_reset_cooldown_status(
    db: Session,
    account_id: int,
    now: Optional[datetime] = None,
) -> tuple[bool, Optional[datetime], Optional[datetime]]:
    """
    Returns (can_reset, last_reset_at, next_reset_at) enforcing a strict
    `settings.RESET_COOLDOWN_DAYS` (7 days) window after a reset.
    """
    ref_now = now or datetime.now(timezone.utc)
    last_reset = (
        db.query(LedgerEntry)
        .filter(
            LedgerEntry.account_id == account_id,
            LedgerEntry.entry_type == LedgerEntryType.REVERSAL,
        )
        .order_by(LedgerEntry.created_at.desc(), LedgerEntry.id.desc())
        .first()
    )
    if last_reset is None:
        return True, None, None

    last_at = last_reset.created_at
    if last_at.tzinfo is None:
        last_at = last_at.replace(tzinfo=timezone.utc)
    next_at = last_at + timedelta(days=settings.RESET_COOLDOWN_DAYS)
    return ref_now >= next_at, last_at, next_at

def _build_position_out(p: Position) -> tuple[PositionOut, Decimal, Decimal]:
    curr_price = p.asset.current_price
    mkt_val = round_money(p.quantity * curr_price, dp=2)
    unrealized = round_money(mkt_val - p.cost_basis, dp=2)
    unrealized_pct = Decimal("0.0")
    if p.average_cost > 0:
        unrealized_pct = round_money(((curr_price - p.average_cost) / p.average_cost) * Decimal("100.0"), dp=2)
    out = PositionOut(
        id=p.id,
        asset_id=p.asset_id,
        symbol=p.asset.symbol,
        name=p.asset.name,
        exchange=p.asset.exchange,
        market=p.asset.market,
        quote_currency="INR",
        quantity=p.quantity,
        average_cost=p.average_cost,
        cost_basis=p.cost_basis,
        current_price=curr_price,
        market_value=mkt_val,
        unrealized_pnl=unrealized,
        unrealized_return_pct=unrealized_pct,
        realized_pnl=round_money(p.realized_pnl, dp=2),
    )
    return out, mkt_val, unrealized

def get_portfolio_summary(db: Session, account: Account) -> PortfolioSummaryOut:
    positions = db.query(Position).join(Asset).filter(
        Position.account_id == account.id,
        Position.quantity > 0
    ).all()

    position_outs = []
    total_market_val = Decimal("0.0")
    total_cost_basis = Decimal("0.0")
    total_unrealized = Decimal("0.0")

    for p in positions:
        p_out, mkt_val, unrealized = _build_position_out(p)
        total_market_val += mkt_val
        total_cost_basis += p.cost_basis
        total_unrealized += unrealized
        position_outs.append(p_out)

    # Realized P&L & fees across unified INR account (NSE Equities + Crypto)
    realized_agg = db.query(func.coalesce(func.sum(Position.realized_pnl), 0)).filter(
        Position.account_id == account.id,
    ).scalar()
    total_realized_pnl = round_money(Decimal(str(realized_agg)), dp=2)

    fees_agg = db.query(func.coalesce(func.sum(Execution.fees), 0)).join(Order).filter(
        Order.account_id == account.id,
    ).scalar()
    total_fees = round_money(Decimal(str(fees_agg)), dp=2)

    cash = round_money(account.cash_balance, dp=2)
    total_val = round_money(cash + total_market_val, dp=2)

    total_unrealized_pct = Decimal("0.0")
    if total_cost_basis > 0:
        total_unrealized_pct = round_money((total_unrealized / total_cost_basis) * Decimal("100.0"), dp=2)

    # Asset allocations (Cash INR + NSE Equities + Crypto Holdings)
    allocations = []
    if total_val > 0:
        cash_pct = round_money((cash / total_val) * Decimal("100.0"))
        allocations.append({
            "symbol": "Cash (INR)",
            "name": "Virtual Cash",
            "market_value": float(cash),
            "percentage": float(cash_pct)
        })
        for p_out in position_outs:
            pct = round_money((Decimal(str(p_out.market_value)) / total_val) * Decimal("100.0"))
            allocations.append({
                "symbol": p_out.symbol,
                "name": p_out.name,
                "market_value": float(p_out.market_value),
                "percentage": float(pct)
            })

    can_reset, last_reset_at, next_reset_at = get_reset_cooldown_status(db, account.id)

    return PortfolioSummaryOut(
        total_portfolio_value=total_val,
        available_cash=cash,
        total_market_value=round_money(total_market_val),
        total_unrealized_pnl=round_money(total_unrealized),
        total_unrealized_return_pct=total_unrealized_pct,
        total_realized_pnl=total_realized_pnl,
        total_fees_paid=total_fees,
        currency="INR",
        positions=position_outs,
        allocations=allocations,
        can_reset=can_reset,
        last_reset_at=last_reset_at,
        next_reset_at=next_reset_at,
        reset_cooldown_days=settings.RESET_COOLDOWN_DAYS,
    )

