import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Navbar } from '../components/Navbar';

describe('Dark Mode Toggle in Navbar', () => {
  it('renders dark mode toggle button and triggers theme handler', () => {
    const onToggleTheme = vi.fn();

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Navbar
          user={null}
          portfolio={null}
          theme="light"
          onToggleTheme={onToggleTheme}
          onLogout={vi.fn()}
          onOpenAuth={vi.fn()}
        />
      </MemoryRouter>
    );

    const btn = screen.getByTestId('theme-toggle');
    expect(btn).toBeInTheDocument();
    expect(screen.getByText('Dark')).toBeInTheDocument();

    fireEvent.click(btn);
    expect(onToggleTheme).toHaveBeenCalledTimes(1);
  });

  it('displays Light label when dark mode is active', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Navbar
          user={null}
          portfolio={null}
          theme="dark"
          onToggleTheme={vi.fn()}
          onLogout={vi.fn()}
          onOpenAuth={vi.fn()}
        />
      </MemoryRouter>
    );

    const btn = screen.getByTestId('theme-toggle');
    expect(btn).toHaveAttribute('aria-label', 'Switch to light mode');
    expect(screen.getByText('Light')).toBeInTheDocument();
  });
});
