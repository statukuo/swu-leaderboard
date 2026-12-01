import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import { apiRoutes } from './routes/index.js';
import { errorHandler } from './middleware/error.middleware.js';
import type { AppContext } from './types/context.js';

export function createApp(ctx: AppContext): Express {
  const { config } = ctx;
  const app = express();
  // Railway terminates TLS at its proxy.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Card images served at /cards/leaders/*.webp and /cards/bases/*.webp.
  // Paths stored in cards.json stay unchanged; only the source directory moves.
  app.use('/cards', express.static(path.join(config.cardsDataDir, 'cards')));

  app.use('/api', apiRoutes(ctx));

  // Serve the built React app, falling back to index.html for client-side routes.
  const indexHtml = path.join(config.webDistDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.webDistDir, { index: false }));
    app.get('/{*splat}', (_req, res) => res.sendFile(indexHtml));
  }

  app.use(errorHandler);
  return app;
}
