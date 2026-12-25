import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { BrandLoader } from './components/BrandLoader.jsx';
import { Landing } from './pages/Landing.jsx';

const MapApp = lazy(() => import('./app/MapApp.jsx').then((m) => ({ default: m.MapApp })));

// Old /fare links go to the original calculator, keeping ?pickup=&dropoff=
function FareRedirect() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/app', search }} replace />;
}

export function App() {
  return (
    <>
      <Suspense fallback={<BrandLoader message="Loading..." />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/fare" element={<FareRedirect />} />
          <Route path="/app" element={<MapApp />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}
