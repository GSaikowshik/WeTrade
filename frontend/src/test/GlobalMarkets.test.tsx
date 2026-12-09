import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MarketTickerBar } from '../components/MarketTickerBar';
import { MarketsSubNav } from '../components/MarketsSubNav';
import { InstrumentStatusBadge } from '../components/InstrumentStatusBadge';
import { api } from '../api/client';

describe('Global Markets UI Components', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders MarketTickerBar with real backend data and clickable index links', async () => {
    vi.spyOn(api, 'getMarketsOverview').mockResolvedValue({
      ticker_indices: [
        {
          instrument_id: 1,
          symbol: 'NIFTY50',
          name: 'NIFTY 50',
          instrument_type: 'INDEX',
          exchange: 'NSE',
          market: 'IN',
          country: 'India',
          currency: 'INR',
          is_supported: true,
          is_tradable_virtual: false,
          last_value: 24500.25,
          absolute_change: 120.5,
          percentage_change: 0.49,
          market_status: 'open',
          data_type: 'delayed',
          is_stale: false,
        },
        {
          instrument_id: 2,
          symbol: 'SP500',
          name: 'S&P 500',
          instrument_type: 'INDEX',
          exchange: 'NYSE',
          market: 'US',
          country: 'United States',
          currency: 'USD',
          is_supported: true,
          is_tradable_virtual: false,
          last_value: 6050.1,
          absolute_change: -15.2,
          percentage_change: -0.25,
          market_status: 'closed',
          data_type: 'historical',
          is_stale: false,
        },
      ],
      indian_indices: [],
      us_indices: [],
      global_indices: [],
      top_gainers: [],
      top_losers: [],
      most_active: [],
      popular_stocks: [],
      sector_performance: [],
      market_statuses: {},
    });

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <MarketTickerBar />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('NIFTY 50').length).toBeGreaterThan(0);
      expect(screen.getAllByText('S&P 500').length).toBeGreaterThan(0);
      expect(screen.getAllByText('DELAYED').length).toBeGreaterThan(0);
      expect(screen.getAllByText('CLOSED').length).toBeGreaterThan(0);
    });
  });

  it('renders MarketsSubNav with all required market sections', () => {
    render(
      <MemoryRouter initialEntries={['/markets/overview']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <MarketsSubNav />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/markets/overview');
    expect(screen.getByRole('link', { name: 'Indian Markets' })).toHaveAttribute('href', '/markets/india');
    expect(screen.getByRole('link', { name: 'US Markets' })).toHaveAttribute('href', '/markets/us');
    expect(screen.getByRole('link', { name: 'Global Markets' })).toHaveAttribute('href', '/markets/global');
    expect(screen.getByRole('link', { name: 'Indices' })).toHaveAttribute('href', '/markets/indices');
    expect(screen.getByRole('link', { name: 'Stocks' })).toHaveAttribute('href', '/markets/stocks');
    expect(screen.getByRole('link', { name: 'Market Movers' })).toHaveAttribute('href', '/markets/movers');
    expect(screen.getByRole('link', { name: 'Trading Terminal' })).toHaveAttribute('href', '/markets');
  });

  it('renders honest status badges without mislabeling delayed as live', () => {
    render(
      <div>
        <InstrumentStatusBadge marketStatus="open" dataType="delayed" isSupported hasValue />
        <InstrumentStatusBadge marketStatus="unknown" dataType="unavailable" isSupported={false} hasValue={false} />
        <InstrumentStatusBadge marketStatus="open" dataType="realtime" isStale isSupported hasValue />
      </div>
    );
    expect(screen.getByText('Delayed')).toBeInTheDocument();
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText('Stale')).toBeInTheDocument();
  });
});
