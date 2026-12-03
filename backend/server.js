import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from './config.js';
import { testConnection, ensureDatabase } from './db.js';
import aiRouter from './routes/ai.js';
import routingRouter from './routes/routing.js';
import geoRouter from './routes/geo.js';
import placesRouter from './routes/places.js';
import { sendIndex } from './lib/spa.js';
import { notFoundHandler, errorHandler } from './middleware/error.js';
import { logger, requestLogger } from './lib/logger.js';
import { metricsMiddleware, getMetrics, getMetricsContentType } from './lib/metrics.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Trust proxy (required on Render, Fly.io, Heroku, etc.) so req.ip works correctly
// behind the load balancer.
if (env.isProd) {
  app.set('trust proxy', 1);
}

fs.mkdirSync(env.uploads.dir, { recursive: true });

// ── Middleware ──────────────────────────────────────────
const corsOrigin = env.corsOrigins.includes('*') ? true : (env.corsOrigins.length ? env.corsOrigins : false);
app.use(cors({
  origin: corsOrigin,
  credentials: true,
}));

app.use(helmet({
  contentSecurityPolicy: env.isProd
    ? {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'https:', 'blob:'],
          connectSrc: ["'self'", 'https:'],
          frameSrc: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: [],
        },
      }
    : false,
  crossOriginEmbedderPolicy: false,
  hsts: env.isProd ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  noSniff: true,
  xssFilter: true,
  frameguard: { action: 'deny' },
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── Structured request logging (pino) ─────────────────────
app.use(requestLogger);

// ── Prometheus metrics ────────────────────────────────────
app.use(metricsMiddleware);

// ── API Routes ──────────────────────────────────────────
app.use('/api/ai', aiRouter);
app.use('/api/route', routingRouter);
app.use('/api/geo', geoRouter);
app.use('/api/places', placesRouter);

// Health check
app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'fairtrike-backend' }));

// Prometheus metrics
app.get('/metrics', async (_req, res) => {
  try {
    const metrics = await getMetrics();
    res.set('Content-Type', getMetricsContentType());
    res.send(metrics);
  } catch (err) {
    logger.error({ err }, 'Failed to generate metrics');
    res.status(500).send('Failed to generate metrics');
  }
});

// 404 for unknown API routes
app.use('/api', notFoundHandler);

// ── Serve the built React app ───────────────────────────
const distDir = path.resolve(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));

  const APP_ONLY_PATHS = [
    /^\/$/,
    /^\/app(\/|$)/,
    /^\/assets(\/|$)/,
    /^\/favicon/,
    /^\/manifest/,
    /^\/icons/,
    /^\/seal/,
    /^\/fairtrike-logo/,
  ];

  // Catch-all: serve the SPA for app routes, everything else falls through to 404
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    if (APP_ONLY_PATHS.some((re) => re.test(req.path))) {
      return sendIndex(res, distDir, req);
    }
    res.status(404).send('Not found');
  });

  console.log(`🌐 Serving frontend from ${distDir}`);
} else {
  console.log('⚠️  frontend/dist not found — API-only mode. Run `npm run setup` in the project root to build it.');
}

// ── Central error handler (must be last) ────────────────
app.use(errorHandler);

// ── Start ───────────────────────────────────────────────
const isVercel = Boolean(process.env.VERCEL);

if (!isVercel) {
  const server = app.listen(env.port, async () => {
    console.log(`🚀 Fairtrike backend running at http://localhost:${env.port}`);
    console.log(`📡 API base: http://localhost:${env.port}/api`);

    try {
      await testConnection();
      await ensureDatabase();
    } catch (err) {
      console.error('❌ Startup database check failed:', err.message);
      console.error('   Verify PostgreSQL is running and backend/.env credentials are correct.');
    }
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`❌ Port ${env.port} is already in use — a previous server instance is likely still running.`);
      console.error(`   Fix: free the Fairtrike ports, then start again:`);
      console.error(`     PowerShell: Get-NetTCPConnection -LocalPort ${env.port} -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`);
      console.error(`     or:         npx kill-port ${env.port}`);
      process.exit(1);
    }
    throw err;
  });
}

// Export for Vercel serverless (see api/index.js)
export default app;
