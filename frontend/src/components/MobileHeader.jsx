import React from 'react';
import { Link } from 'react-router-dom';

export function MobileHeader() {
  return (
    <header className="fixed top-0 w-full z-50 bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
      <div className="h-16 px-margin flex items-center justify-between">
        <Link to="/dashboard" className="flex items-center gap-space-sm" style={{ textDecoration: 'none' }}>
          <img src="/fairtrike-logo.png" alt="Fairtrike logo" className="w-12 h-12 object-contain" />
          <div className="flex flex-col">
            <span className="text-headline-sm text-primary leading-tight font-bold">Fairtrike</span>
            <span className="text-label-sm text-secondary uppercase tracking-wider">Tricycle Transit</span>
          </div>
        </Link>
        <div className="flex items-center gap-space-xs px-space-sm py-1 bg-secondary-container/40 rounded-full">
          <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
          <span className="text-label-sm text-on-secondary-container">Active Zone</span>
        </div>
      </div>
    </header>
  );
}
