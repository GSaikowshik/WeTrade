"""Typed exceptions for the market_data package."""


class MarketDataError(Exception):
    """Base exception for all market_data errors."""


class MarketDataUnavailable(MarketDataError):
    """Raised when every configured provider fails to supply market data."""


class ProviderError(MarketDataError):
    """Raised by an individual provider on upstream or parsing failure."""


class ProviderBlockedError(ProviderError):
    """Raised when an upstream provider blocks requests (e.g., HTTP 401/403/451 geo-block)."""


class ProviderRateLimitError(ProviderError):
    """Raised when an upstream provider returns HTTP 429 or 418 rate-limit/ban."""

    def __init__(self, message: str, retry_after: float = 60.0):
        super().__init__(message)
        self.retry_after = max(1.0, float(retry_after))


class InvalidRequestError(MarketDataError, ValueError):
    """Raised when the caller passes an unsupported symbol, interval, or range."""
