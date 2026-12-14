import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { pino } from 'pino';
import { pinoHttp } from 'pino-http';
import { config } from './config.js';
import { apiLimiter, errorHandler, identify, notFound } from './middleware.js';
import { dbReady, one } from './db.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { publicRouter } from './routes/public.js';
import { PUBLIC } from './services/polls.js';

export const logger = pino({ level: process.env.LOG_LEVEL || (config.isProd ? 'info' : 'warn') });

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: ["'self'"],
          // Only force https where the site is actually served over https.
          upgradeInsecureRequests: config.isProd ? [] : null,
        },
      },
    }),
  );
  app.use(compression());
  app.use(pinoHttp({ logger, autoLogging: config.isProd }));
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser(config.cookieSecret));

  app.get('/api/health', async (_req, res) => {
    res.json({ ok: true, db: await dbReady() });
  });

  const api = express.Router();
  api.use(apiLimiter, identify);
  api.use(publicRouter);
  api.use(authRouter);
  api.use('/admin', adminRouter);
  api.use(notFound);
  app.use('/api', api);

  // In production the API also serves the built client, so the site is one
  // origin and cookies need no cross-site configuration.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(here, '../../client/dist');
  const indexPath = path.join(clientDist, 'index.html');
  if (existsSync(indexPath)) {
    const indexHtml = readFileSync(indexPath, 'utf8');
    const page = (title: string, description: string, url: string) =>
      indexHtml
        .replaceAll('__OG_TITLE__', escapeHtml(title))
        .replaceAll('__OG_DESCRIPTION__', escapeHtml(description))
        .replaceAll('__OG_URL__', escapeHtml(url))
        .replaceAll('__OG_IMAGE__', escapeHtml(`${config.publicUrl}/og.png`));
    const defaultPage = page(
      `${config.brandName}: See Where You Stand.`,
      'One question. Thousands of opinions. Vote with one tap and see where you stand.',
      config.publicUrl,
    );

    app.use(express.static(clientDist, { index: false, maxAge: config.isProd ? '7d' : 0 }));

    // Shared links get the question itself as the link preview.
    app.get('/p/:slug', async (req, res) => {
      const poll = await one<{ question: string; slug: string }>(
        `select p.question, p.slug from polls p where p.slug = $1 and ${PUBLIC}`,
        [String(req.params.slug)],
      );
      res.type('html').send(
        poll
          ? page(poll.question, `What's your answer? Vote with one tap and see where you stand on ${config.brandName}.`, `${config.publicUrl}/p/${poll.slug}`)
          : defaultPage,
      );
    });
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.type('html').send(defaultPage);
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
