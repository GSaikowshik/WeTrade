import React from 'react';

interface DeveloperCreditsProps {
  className?: string;
}

export const DeveloperCredits: React.FC<DeveloperCreditsProps> = ({ className = '' }) => (
  <span className={`text-xs text-slate-500 ${className}`}>
    Developed by{' '}
    <a
      href="https://gsaikowshik.is-a.dev"
      target="_blank"
      rel="noopener noreferrer"
      className="font-bold text-slate-700 hover:text-emerald-600 underline underline-offset-2 transition-colors"
    >
      GANDIKOTASAIKOWSIK
    </a>{' '}
    and{' '}
    <a
      href="https://www.linkedin.com/in/rushi-karthik-akella-835316342/"
      target="_blank"
      rel="noopener noreferrer"
      className="font-bold text-slate-700 hover:text-emerald-600 underline underline-offset-2 transition-colors"
    >
      RUSHIKARTHIK
    </a>
  </span>
);
