import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from '../pages/LandingPage';
import { LegalPage } from '../pages/LegalPage';

describe('Landing Page Legal Links & Pages', () => {
  it('renders Privacy Policy and Terms & Conditions links on the landing page', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <LandingPage user={null} theme="light" onToggleTheme={vi.fn()} onOpenAuth={vi.fn()} />
      </MemoryRouter>
    );

    const privacyLink = screen.getByRole('link', { name: 'Privacy Policy' });
    const termsLink = screen.getByRole('link', { name: 'Terms & Conditions' });
    expect(privacyLink).toHaveAttribute('href', '/privacy');
    expect(termsLink).toHaveAttribute('href', '/terms');

    const dev1 = screen.getByRole('link', { name: 'GANDIKOTASAIKOWSIK' });
    const dev2 = screen.getByRole('link', { name: 'AKELLARUSHIKARTHIK' });
    expect(dev1).toHaveAttribute('href', 'https://gsaikowshik.is-a.dev');
    expect(dev2).toHaveAttribute('href', 'https://www.linkedin.com/in/rushi-karthik-akella-835316342/');
  });

  it('renders Privacy Policy content accurately', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <LegalPage doc="privacy" user={null} theme="light" onToggleTheme={vi.fn()} onOpenAuth={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByText(/Educational Simulation Scope/i)).toBeInTheDocument();
    expect(screen.getByText(/Public Market Data Feeds/i)).toBeInTheDocument();
  });

  it('renders Terms & Conditions content accurately including 7-day reset policy', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <LegalPage doc="terms" user={null} theme="light" onToggleTheme={vi.fn()} onOpenAuth={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Terms & Conditions' })).toBeInTheDocument();
    expect(screen.getByText(/7-Day Balance Reset Policy/i)).toBeInTheDocument();
    expect(screen.getByText(/Educational Purpose Only — Not a Brokerage/i)).toBeInTheDocument();
  });
});
