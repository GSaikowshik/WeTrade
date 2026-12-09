import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from '../pages/LandingPage';

describe('LandingPage Markets Mega Menu', () => {
  const renderLanding = () =>
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <LandingPage user={null} theme="light" onToggleTheme={vi.fn()} onOpenAuth={vi.fn()} />
      </MemoryRouter>
    );

  it('preserves existing Indian Stocks, US Stocks, and Crypto previews', () => {
    renderLanding();

    expect(screen.getAllByText('RELIANCE').length).toBeGreaterThan(0);
    expect(screen.getAllByText('AAPL').length).toBeGreaterThan(0);
    expect(screen.getAllByText('BTC').length).toBeGreaterThan(0);

    const demoLinks = screen.getAllByText('Explore in the demo');
    expect(demoLinks).toHaveLength(3);
  });

  it('opens Indian Stocks mega menu with real routes and future feature labels', () => {
    renderLanding();

    const selectorGroup = screen.getByRole('group', { name: 'Market mega menu selector' });
    const indianBtn = selectorGroup.querySelector('button:nth-of-type(2)') as HTMLButtonElement;
    fireEvent.click(indianBtn);

    const region = screen.getByRole('region', { name: 'Indian Stocks menu' });
    expect(region).toBeInTheDocument();
    expect(screen.getByText('Explore Indian Markets')).toBeInTheDocument();
    expect(screen.getByText('Learn and Practise')).toBeInTheDocument();
    expect(screen.getByText('Trading Tools')).toBeInTheDocument();
    expect(screen.getByText('Beginner Learning')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Market Overview/i })).toHaveAttribute('href', '/markets');
    expect(screen.getByRole('link', { name: /Trade Journal/i })).toHaveAttribute('href', '/journal');
    expect(screen.getByRole('link', { name: /Portfolio Tracking/i })).toHaveAttribute('href', '/portfolio');
    expect(screen.getAllByText('Future feature').length).toBeGreaterThan(0);
  });

  it('opens US Stocks and Crypto mega menus with relevant working links', () => {
    renderLanding();

    const selectorGroup = screen.getByRole('group', { name: 'Market mega menu selector' });
    const usBtn = selectorGroup.querySelector('button:nth-of-type(3)') as HTMLButtonElement;
    const cryptoBtn = selectorGroup.querySelector('button:nth-of-type(4)') as HTMLButtonElement;

    fireEvent.click(usBtn);
    expect(screen.getByRole('region', { name: 'US Stocks menu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Virtual Buy and Sell Practice/i })).toHaveAttribute(
      'href',
      '/dashboard'
    );

    fireEvent.click(cryptoBtn);
    expect(screen.getByRole('region', { name: 'Crypto menu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Explore Cryptocurrencies/i })).toHaveAttribute(
      'href',
      '/markets?tab=crypto'
    );
    expect(screen.getByRole('link', { name: /Risk Management Learning/i })).toHaveAttribute(
      'href',
      '/learn'
    );
  });

  it('closes the mega menu on Escape key and outside click', () => {
    renderLanding();

    const selectorGroup = screen.getByRole('group', { name: 'Market mega menu selector' });
    const indianBtn = selectorGroup.querySelector('button:nth-of-type(2)') as HTMLButtonElement;

    fireEvent.click(indianBtn);
    expect(screen.getByRole('region', { name: 'Indian Stocks menu' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Indian Stocks menu' })).not.toBeInTheDocument();

    fireEvent.click(indianBtn);
    expect(screen.getByRole('region', { name: 'Indian Stocks menu' })).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('region', { name: 'Indian Stocks menu' })).not.toBeInTheDocument();
  });

  it('reveals landing sections smoothly when scrolled into view', () => {
    const { container } = renderLanding();
    const revealEls = container.querySelectorAll('.wt-reveal');
    expect(revealEls.length).toBeGreaterThan(0);
    revealEls.forEach((el) => {
      expect(el).toHaveAttribute('data-revealed', 'true');
    });
  });
});
