import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { BrandLoader } from './components/BrandLoader.jsx';
import { Landing } from './pages/Landing.jsx';
import { FareCalculator } from './pages/FareCalculator.jsx';

const MapApp = lazy(() => import('./app/MapApp.jsx').then((m) => ({ default: m.MapApp })));

export function App() {
  return (
    <>
      <Suspense fallback={<BrandLoader message="Loading..." />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/fare" element={<FareCalculator />} />
          <Route path="/app" element={<MapApp />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}
