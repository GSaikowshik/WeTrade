from datetime import datetime, timezone
from decimal import Decimal
import json
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.models import (
    Account,
    Asset,
    Execution,
    LedgerEntry,
    LedgerEntryType,
    Order,
    OrderStatus,
    Position,
)
from app.schemas import PortfolioSummaryOut, PositionOut, LedgerEntryOut, ExecutionOut
from app.dependencies import get_current_account
from app.services.market_data_sync import sync_assets_quotes
from app.services.crypto_market_sync import sync_crypto_assets_quotes
from app.services.portfolio import get_portfolio_summary, get_reset_cooldown_status

router = APIRouter(tags=["Portfolio, Ledger & Executions"])

async def _sync_held_assets(db: Session, account_id: int) -> None:
    held_assets = (
        db.query(Asset)
        .join(Position, Position.asset_id == Asset.id)
        .filter(Position.account_id == account_id, Position.quantity > 0)
        .all()
    )
    equity_assets = [a for a in held_assets if a.market != "crypto"]
    crypto_assets = [a for a in held_assets if a.market == "crypto"]
    if equity_assets:
        await sync_assets_quotes(db, equity_assets)
    if crypto_assets:
        await sync_crypto_assets_quotes(db, crypto_assets)

@router.get("/portfolio", response_model=PortfolioSummaryOut)
async def get_portfolio(
    current_account: Account = Depends(get_current_account),
    db: Session = Depends(get_db)
):
    await _sync_held_assets(db, current_account.id)
    return get_portfolio_summary(db=db, account=current_account)

@router.get("/portfolio/positions", response_model=List[PositionOut])
async def get_positions(
    current_account: Account = Depends(get_current_account),
    db: Session = Depends(get_db)
):
    await _sync_held_assets(db, current_account.id)
    summary = get_portfolio_summary(db=db, account=current_account)
    return summary.positions

@router.post("/portfolio/reset", response_model=PortfolioSummaryOut)
def reset_portfolio(
    current_account: Account = Depends(get_current_account),
    db: Session = Depends(get_db)
):
    """
    Resets a beginner's unified paper-trading account back to ₹10,00,000.00 INR,
    cancelling pending orders, clearing open positions (NSE & Crypto), and appending
    a REVERSAL ledger entry. Enforces a strict 7-day cooldown between resets.
    """
    account = db.query(Account).filter(Account.id == current_account.id).with_for_update().first()
    now = datetime.now(timezone.utc)
    can_reset, _, next_reset_at = get_reset_cooldown_status(db, account.id, now=now)
    if not can_reset and next_reset_at is not None:
        remaining = next_reset_at - now
        days = max(0, remaining.days)
        hours = max(0, remaining.seconds // 3600)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Account reset is limited to once every {settings.RESET_COOLDOWN_DAYS} days. "
                f"Next reset available in {days}d {hours}h (after {next_reset_at.strftime('%Y-%m-%d %H:%M UTC')})."
            ),
        )

    starting_balance = Decimal(str(settings.STARTING_BALANCE_INR))
    delta = starting_balance - account.cash_balance

    # Cancel any pending limit orders
    pending_orders = db.query(Order).filter(
        Order.account_id == account.id,
        Order.status == OrderStatus.PENDING,
    ).all()
    for ord_ in pending_orders:
        ord_.status = OrderStatus.CANCELLED

    # Reset open positions & realized P&L for a clean practice cycle
    positions = db.query(Position).filter(Position.account_id == account.id).all()
    for pos in positions:
        pos.quantity = Decimal("0.0")
        pos.average_cost = Decimal("0.0")
        pos.cost_basis = Decimal("0.0")
        pos.realized_pnl = Decimal("0.0")

    account.cash_balance = starting_balance
    db.add(
        LedgerEntry(
            account_id=account.id,
            entry_type=LedgerEntryType.REVERSAL,
            currency=account.base_currency,
            amount=delta,
            resulting_balance=starting_balance,
            created_at=now,
            metadata_json=json.dumps({"description": "Paper wallet reset to starting ₹10,00,000.00 INR"}),
        )
    )
    db.commit()
    db.refresh(account)
    return get_portfolio_summary(db=db, account=account)

@router.get("/ledger", response_model=List[LedgerEntryOut])
def get_ledger(
    limit: int = Query(100, le=200),
    current_account: Account = Depends(get_current_account),
    db: Session = Depends(get_db)
):
    entries = db.query(LedgerEntry).filter(
        LedgerEntry.account_id == current_account.id
    ).order_by(LedgerEntry.created_at.desc(), LedgerEntry.id.desc()).limit(limit).all()
    return entries

@router.get("/executions", response_model=List[ExecutionOut])
def get_executions(
    limit: int = Query(100, le=200),
    current_account: Account = Depends(get_current_account),
    db: Session = Depends(get_db)
):
    executions = db.query(Execution).join(Order).filter(
        Order.account_id == current_account.id
    ).order_by(Execution.executed_at.desc()).limit(limit).all()
    return executions

