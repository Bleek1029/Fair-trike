import React, { useState } from 'react';
import { Icon } from './Icon.jsx';

// ── Data sources & disclaimer panel ──
// Shown as a collapsible card on the fare-calculator page.
// All zone/fare data is unverified; fares are estimates, not official quotations.
// FairTrike is not affiliated with the City of Olongapo, OCTD, or any TODA.
export function DataSourcesPanel({ open = false, onClose }) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-sources-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-8 bg-inverse-surface/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] rounded-2xl bg-surface-container-high text-on-surface shadow-2xl p-space-lg flex flex-col gap-space-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 id="data-sources-title" className="text-headline-sm text-on-surface font-bold">
              Data sources &amp; disclaimer
            </h3>
            <p className="text-[11px] text-on-surface-variant mt-1 leading-snug">
              Zone and fare data is community-collected and unverified.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-surface-container-highest transition-colors"
            aria-label="Close"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="flex flex-col gap-space-sm">
          <div className="border-l-2 border-primary pl-2 py-1">
            <h4 className="text-label-sm text-on-surface font-bold">Zone mapping — unverified</h4>
            <ul className="text-[11px] text-on-surface-variant list-disc list-inside mt-1 space-y-0.5">
              <li>
                Zone 1 (Orange): Banicain, West Tapinac, New Ilalim
              </li>
              <li>
                Zone 2 (Green): East Tapinac, Kalaklan, Pag-asa, East Bajac-Bajac
              </li>
              <li>
                Zone 3 (Blue): Gordon Heights, Santa Rita, Mabayuan, Old Cabalan
              </li>
              <li>
                <span className="font-bold">West Bajac-Bajac:</span> disputed — listed under Zone 3
                only "in local route guides". Confirm with TODA/OCTD.
              </li>
              <li>
                <span className="font-bold">Unassigned:</span> Asinan, Barretto, New Cabalan,
                New Kababae, New Kalalake — verify against PSA/city data.
              </li>
            </ul>
          </div>

          <div className="border-l-2 border-warning pl-2 py-1">
            <h4 className="text-label-sm text-on-surface font-bold">Fares — estimates only</h4>
            <ul className="text-[11px] text-on-surface-variant list-disc list-inside mt-1 space-y-0.5">
              <li>
                Base fare ₱30.00 flag-down (flat; per-km rate ₱0).
              </li>
              <li>
                PWD / student-senior statutory 20% discount → ₱24.00 minimum.
              </li>
              <li>
                Not an official quotation. "Zone not confirmed" flag shown when
                either endpoint is in an unconfirmed area.
              </li>
            </ul>
          </div>

          <div className="border-l-2 border-error pl-2 py-1">
            <h4 className="text-label-sm text-on-surface font-bold">Affiliation</h4>
            <p className="text-[11px] text-on-surface-variant mt-1 leading-snug">
              Not affiliated with the City of Olongapo, OCTD, or any TODA.
              Zone boundaries and terminal locations are pending field
              verification.
            </p>
          </div>

          <div className="pt-2 border-t border-surface-container-highest">
            <p className="text-[10px] text-outline text-center">
              See DATA_SOURCES.md for full source list and what still needs field
              collection.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-space-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-space-md h-10 rounded-lg bg-surface-container-high text-label-lg font-bold"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
