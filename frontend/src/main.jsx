import React, { Component } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App.jsx';
import { LoadingProvider } from './loading/LoadingContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import 'leaflet/dist/leaflet.css';
import './css/design-update.css';
import './css/mobile-map.css';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error: null };
  }
  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] App crashed:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="brand-loader" style={{ background: '#fee2e2' }}>
          <div className="brand-loader-inner">
            <div className="brand-loader-msg" style={{ color: '#dc2626' }}>
              App failed to load.{' '}
              <button
                onClick={() => window.location.reload()}
                style={{
                  marginLeft: 8,
                  padding: '4px 12px',
                  background: '#dc2626',
                  color: 'white',
                  border: 'none',
                  borderRadius: 4,
                  cursor: 'pointer',
                }}
              >
                Retry
              </button>
            </div>
            <pre style={{ textAlign: 'left', fontSize: 11, maxHeight: 200, overflow: 'auto', color: '#991b1b' }}>
              {this.state.error?.message}
            </pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* non-fatal */ });
  });
}

function dismissBootSplash() {
  const el = document.getElementById('boot-splash');
  if (!el || el.dataset.done) return;
  el.dataset.done = '1';
  el.classList.add('boot-hidden');
  setTimeout(() => el.remove(), 450);
}

const rootEl = document.getElementById('root');
const root = createRoot(rootEl);

const BOOT_MIN_MS = 5000;
const BOOT_BACKSTOP_MS = 7000;
const bootStart = Date.now();
function dismissBootWhenReady() {
  const wait = Math.max(0, BOOT_MIN_MS - (Date.now() - bootStart));
  setTimeout(dismissBootSplash, wait);
}
setTimeout(dismissBootSplash, BOOT_BACKSTOP_MS);

if (document.readyState === 'complete') {
  dismissBootWhenReady();
} else {
  window.addEventListener('load', dismissBootWhenReady, { once: true });
}

root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <LoadingProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </LoadingProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>
);
