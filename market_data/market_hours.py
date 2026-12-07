"""NSE market hours and UTC timestamp helpers."""

from __future__ import annotations

from datetime import datetime, time, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
NSE_OPEN_TIME = time(9, 15)
NSE_CLOSE_TIME = time(15, 30)


def ensure_utc(dt: datetime) -> datetime:
    """Normalizes any datetime to timezone-aware UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def epoch_to_utc(epoch_seconds: int | float) -> datetime:
    """Converts epoch seconds to a timezone-aware UTC datetime."""
    return datetime.fromtimestamp(float(epoch_seconds), tz=timezone.utc)


def is_nse_market_open(now_utc: Optional[datetime] = None) -> bool:
    """
    Returns True if the given UTC instant falls inside NSE regular cash session:
    Monday-Friday, 09:15-15:30 IST.
    """
    current_utc = ensure_utc(now_utc or datetime.now(timezone.utc))
    current_ist = current_utc.astimezone(IST)
    if current_ist.weekday() >= 5:  # Saturday=5, Sunday=6
        return False
    t = current_ist.time()
    return NSE_OPEN_TIME <= t <= NSE_CLOSE_TIME


def next_nse_open_utc(now_utc: Optional[datetime] = None) -> datetime:
    """Computes the next NSE 09:15 IST opening timestamp in UTC."""
    current_utc = ensure_utc(now_utc or datetime.now(timezone.utc))
    current_ist = current_utc.astimezone(IST)

    candidate_date = current_ist.date()
    if current_ist.weekday() < 5 and current_ist.time() < NSE_OPEN_TIME:
        candidate = datetime.combine(candidate_date, NSE_OPEN_TIME, tzinfo=IST)
        return candidate.astimezone(timezone.utc)

    # Advance to next weekday
    days_ahead = 1
    while True:
        next_date = candidate_date + timedelta(days=days_ahead)
        if next_date.weekday() < 5:
            candidate = datetime.combine(next_date, NSE_OPEN_TIME, tzinfo=IST)
            return candidate.astimezone(timezone.utc)
        days_ahead += 1


def classify_quote_status(
    observed_at_utc: datetime,
    now_utc: Optional[datetime] = None,
    proves_live_freshness: bool = False,
) -> str:
    """
    Enforces Hard Rules 4 and 9:
    - Outside NSE market hours (09:15-15:30 IST, Mon-Fri): 'historical'
    - Inside NSE market hours: 'live' ONLY if response proves freshness; otherwise 'delayed'
    """
    reference_now = ensure_utc(now_utc or datetime.now(timezone.utc))
    if not is_nse_market_open(reference_now):
        return "historical"
    observed_utc = ensure_utc(observed_at_utc)
    if not is_nse_market_open(observed_utc):
        return "historical"
    if proves_live_freshness:
        return "live"
    return "delayed"
