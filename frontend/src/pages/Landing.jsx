import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandLoader } from '../components/BrandLoader.jsx';

// ── Landing page for the fare-calculator-only Fairtrike ──
// No ride-booking, no driver sign-up, no login. Just tricycle fare estimates
// for Olongapo City.
export function Landing() {
  const navigate = useNavigate();
  const [showContent, setShowContent] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    // Show content after brand loader animation completes
    const timer = setTimeout(() => setShowContent(true), 1200);
    return () => clearTimeout(timer);
  }, []);

  const handleGetStarted = () => {
    setRedirecting(true);
    navigate('/fare', { replace: true });
  };

  if (!showContent) {
    return (
      <BrandLoader message="Loading Fairtrike..." className="min-h-screen" />
    );
  }

  return (
    <main className="min-h-screen bg-[#f8faff] text-slate-800 flex flex-col relative overflow-x-hidden">
      {/* Header */}
      <header className="w-full pt-8 pb-4 px-6 relative z-10">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <Link to="/fare" className="text-xs font-medium text-emerald-800 font-bold hover:text-emerald-950 transition-colors">
            Fare Calculator
          </Link>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-grow flex items-center justify-center px-4 py-6 relative z-10">
        <div className="w-full max-w-[580px] mx-auto bg-white/80 backdrop-blur-sm border border-slate-200/80 rounded-3xl p-6 sm:p-10 shadow-subtle-glow">
          <section className="text-center p-6">
            {/* Brand & Logo */}
            <div className="flex items-center justify-center gap-3.5 mb-4 group cursor-default">
              <div className="relative w-16 h-16 sm:w-18 sm:h-18 flex items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-100/80 p-1.5 shadow-sm transition-transform duration-300 group-hover:scale-105">
                <img
                  alt="Fairtrike Green Tricycle Logo"
                  className="w-full h-full object-contain drop-shadow-sm"
                  loading="eager"
                  src="/fairtrike-logo.png"
                />
              </div>
              <div className="text-left">
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-none">
                  Fairtrike
                </h1>
                <p className="text-[11px] uppercase tracking-wider font-bold text-emerald-700 mt-1">
                  Olongapo City Fare Calculator
                </p>
              </div>
            </div>

            {/* Description */}
            <p className="text-slate-600 text-sm sm:text-base leading-relaxed max-w-md mx-auto font-normal">
              Calculate your Olongapo City tricycle fare before you ride. Flat
              ₱30.00 flag-down fare — PWD and student/senior riders get the
              mandatory 20% discount (₱24.00). Estimates only, not official
              quotations.
            </p>
          </section>

          {/* Call to action */}
          <section className="space-y-4">
            <button
              onClick={handleGetStarted}
              disabled={redirecting}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl bg-brand-900 hover:bg-brand-950 active:scale-[0.99] text-white font-semibold text-base shadow-md hover:shadow-lg transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2"
              type="button"
            >
              <span>Calculate Fare</span>
            </button>
          </section>

          {/* Trust footer */}
          <footer className="w-full pb-8 pt-4 px-4 text-center relative z-10">
            <p className="text-[11px] text-slate-400 font-medium">
              Not affiliated with the City of Olongapo, OCTD, or any TODA. Zone
              boundaries and fares are pending field verification — confirm with
              your driver before riding.
            </p>
          </footer>
        </div>
      </main>
    </main>
  );
}
