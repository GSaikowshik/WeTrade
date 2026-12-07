"""Recorded/mocked JSON fixtures for market_data unit tests."""

from __future__ import annotations

YAHOO_CHART_RELIANCE_1M = {
    "chart": {
        "result": [
            {
                "meta": {
                    "currency": "INR",
                    "symbol": "RELIANCE.NS",
                    "exchangeName": "NSI",
                    "fullExchangeName": "NSE",
                    "instrumentType": "EQUITY",
                    "regularMarketTime": 1796638103,
                    "gmtoffset": 19800,
                    "timezone": "IST",
                    "exchangeTimezoneName": "Asia/Kolkata",
                    "regularMarketPrice": 1339.0,
                    "regularMarketChangePercent": -0.194,
                    "fulldayChange": -2.6,
                    "regularMarketDayHigh": 1348.8,
                    "regularMarketDayLow": 1319.3,
                    "regularMarketVolume": 19455736,
                    "chartPreviousClose": 1341.6,
                    "previousClose": 1341.6,
                },
                "timestamp": [
                    1796615100,
                    1796615160,
                    1796615220,
                    1796615280,
                ],
                "indicators": {
                    "quote": [
                        {
                            "open": [1339.20, None, 1336.40, 1337.00],
                            "high": [1339.50, 1338.00, 1337.10, None],
                            "low": [1331.30, 1335.00, 1332.10, 1334.00],
                            "close": [1335.70, None, 1335.25, 1336.80],
                            "volume": [12500, 0, None, 86931],
                        }
                    ]
                },
            }
        ],
        "error": None,
    }
}

YAHOO_SEARCH_RELIANCE = {
    "quotes": [
        {
            "exchange": "NSI",
            "shortname": "RELIANCE INDUSTRIES LTD",
            "quoteType": "EQUITY",
            "symbol": "RELIANCE.NS",
            "longname": "Reliance Industries Limited",
            "exchDisp": "NSE",
        },
        {
            "exchange": "BSE",
            "shortname": "RELIANCE INDUSTRIES LTD",
            "quoteType": "EQUITY",
            "symbol": "RELIANCE.BO",
            "longname": "Reliance Industries Limited",
            "exchDisp": "BSE",
        },
    ]
}

NSE_MARKET_STATUS = {
    "marketState": [
        {
            "market": "Capital Market",
            "marketStatus": "Open",
            "tradeDate": "07-Dec-2026 11:30",
            "index": "NIFTY 50",
            "last": 25921.2,
            "variation": 222.3,
            "percentChange": 0.87,
            "marketStatusMessage": "Market is Open",
        }
    ]
}

NSE_QUOTE_EQUITY_RELIANCE = {
    "info": {
        "symbol": "RELIANCE",
        "companyName": "Reliance Industries Limited",
    },
    "metadata": {
        "lastUpdateTime": "07-Dec-2026 11:29:50",
    },
    "priceInfo": {
        "lastPrice": 1340.50,
        "change": -1.10,
        "pChange": -0.08,
        "previousClose": 1341.60,
        "open": 1342.00,
        "intraDayHighLow": {
            "min": 1319.30,
            "max": 1348.80,
        },
    },
}

NSE_STOCK_INDICES_NIFTY50 = {
    "timestamp": "07-Dec-2026 11:30:00",
    "data": [
        {
            "symbol": "NIFTY 50",
            "open": 25750.0,
            "dayHigh": 25930.0,
            "dayLow": 25677.0,
            "lastPrice": 25921.2,
            "previousClose": 25698.9,
            "change": 222.3,
            "pChange": 0.87,
            "totalTradedVolume": 123456789,
            "lastUpdateTime": "07-Dec-2026 11:30:00",
            "meta": {"companyName": "NIFTY 50"},
        },
        {
            "symbol": "RELIANCE",
            "open": 1342.0,
            "dayHigh": 1348.8,
            "dayLow": 1319.3,
            "lastPrice": 1340.5,
            "previousClose": 1341.6,
            "change": -1.1,
            "pChange": -0.08,
            "totalTradedVolume": 9876543,
            "lastUpdateTime": "07-Dec-2026 11:29:50",
            "meta": {"companyName": "Reliance Industries Limited"},
        },
    ],
}
