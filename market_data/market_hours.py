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


# Exchange schedules: (tz_name, open_time, close_time, pre_open_time, post_close_time, label)
_EXCHANGE_SCHEDULES: dict[str, tuple[str, time, time, Optional[time], Optional[time], str]] = {
    "NSE": ("Asia/Kolkata", time(9, 15), time(15, 30), time(9, 0), None, "NSE (09:15-15:30 IST)"),
    "BSE": ("Asia/Kolkata", time(9, 15), time(15, 30), time(9, 0), None, "BSE (09:15-15:30 IST)"),
    "NASDAQ": ("America/New_York", time(9, 30), time(16, 0), time(4, 0), time(20, 0), "NASDAQ (09:30-16:00 ET)"),
    "NYSE": ("America/New_York", time(9, 30), time(16, 0), time(4, 0), time(20, 0), "NYSE (09:30-16:00 ET)"),
    "US": ("America/New_York", time(9, 30), time(16, 0), time(4, 0), time(20, 0), "US Equities (09:30-16:00 ET)"),
    "CBOE": ("America/New_York", time(9, 30), time(16, 0), None, None, "CBOE (09:30-16:00 ET)"),
    "LSE": ("Europe/London", time(8, 0), time(16, 30), None, None, "LSE (08:00-16:30 GMT/BST)"),
    "XETRA": ("Europe/Berlin", time(9, 0), time(17, 30), None, None, "XETRA (09:00-17:30 CET)"),
    "EURONEXT": ("Europe/Paris", time(9, 0), time(17, 30), None, None, "Euronext (09:00-17:30 CET)"),
    "TSE": ("Asia/Tokyo", time(9, 0), time(15, 0), None, None, "TSE (09:00-15:00 JST)"),
    "HKEX": ("Asia/Hong_Kong", time(9, 30), time(16, 0), None, None, "HKEX (09:30-16:00 HKT)"),
    "SSE": ("Asia/Shanghai", time(9, 30), time(15, 0), None, None, "SSE (09:30-15:00 CST)"),
    "SZSE": ("Asia/Shanghai", time(9, 30), time(15, 0), None, None, "SZSE (09:30-15:00 CST)"),
    "KRX": ("Asia/Seoul", time(9, 0), time(15, 30), None, None, "KRX (09:00-15:30 KST)"),
    "ASX": ("Australia/Sydney", time(10, 0), time(16, 0), None, None, "ASX (10:00-16:00 AEST)"),
}


def get_exchange_session_info(
    exchange: str,
    now_utc: Optional[datetime] = None,
) -> dict[str, object]:
    """Returns timezone-aware session state ('open' | 'closed' | 'pre_market' | 'post_market' | '24_7' | 'unknown')."""
    ex = (exchange or "NSE").strip().upper()
    ref_utc = ensure_utc(now_utc or datetime.now(timezone.utc))

    if ex in {"CRYPTO", "BINANCE", "COINBASE", "KRAKEN"}:
        return {
            "exchange": ex,
            "is_open": True,
            "session": "24_7",
            "message": "24/7 continuous crypto spot market.",
            "next_open": None,
        }

    sched = _EXCHANGE_SCHEDULES.get(ex)
    if not sched:
        return {
            "exchange": ex,
            "is_open": False,
            "session": "unknown",
            "message": f"Exchange schedule unavailable for {ex}.",
            "next_open": None,
        }

    tz_name, open_t, close_t, pre_t, post_t, label = sched
    tz = ZoneInfo(tz_name)
    local_dt = ref_utc.astimezone(tz)
    t = local_dt.time()

    if local_dt.weekday() < 5:
        if open_t <= t <= close_t:
            return {
                "exchange": ex,
                "is_open": True,
                "session": "open",
                "message": f"{label} regular session open.",
                "next_open": None,
            }
        if pre_t is not None and pre_t <= t < open_t:
            next_open = datetime.combine(local_dt.date(), open_t, tzinfo=tz).astimezone(timezone.utc)
            return {
                "exchange": ex,
                "is_open": False,
                "session": "pre_market",
                "message": f"{label} pre-market session.",
                "next_open": next_open,
            }
        if post_t is not None and close_t < t <= post_t:
            session = "post_market"
            msg = f"{label} post-market session."
        else:
            session = "closed"
            msg = f"{label} regular session closed."
    else:
        session = "closed"
        msg = f"{label} closed (weekend)."

    # Compute next weekday open
    candidate_date = local_dt.date()
    if local_dt.weekday() < 5 and t < open_t:
        next_open = datetime.combine(candidate_date, open_t, tzinfo=tz).astimezone(timezone.utc)
    else:
        days_ahead = 1
        while True:
            nd = candidate_date + timedelta(days=days_ahead)
            if nd.weekday() < 5:
                next_open = datetime.combine(nd, open_t, tzinfo=tz).astimezone(timezone.utc)
                break
            days_ahead += 1

    return {
        "exchange": ex,
        "is_open": False,
        "session": session,
        "message": msg,
        "next_open": next_open,
    }


def classify_exchange_quote_status(
    exchange: str,
    observed_at_utc: datetime,
    now_utc: Optional[datetime] = None,
    proves_live_freshness: bool = False,
) -> str:
    """Classifies quote freshness as 'live', 'delayed', or 'historical' for any supported exchange."""
    info = get_exchange_session_info(exchange, now_utc=now_utc)
    if not info["is_open"]:
        return "historical"
    if proves_live_freshness:
        return "live"
    return "delayed"
