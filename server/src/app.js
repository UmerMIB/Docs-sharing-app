import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config.js';

export const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

if (config.NODE_ENV === 'production') {
  const clientDist = path.resolve(import.meta.dirname, '../../client/dist');
  app.use(express.static(clientDist));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use('/api', (_req, res) => {
  res.status(404).json({ error: { message: 'Not found' } });
});

app.use((err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  const isProd = config.NODE_ENV === 'production';
  const message = status >= 500 && isProd ? 'Internal server error' : (err.message || 'Internal server error');
  const error = { message };
  if (err.details && (!isProd || status < 500)) {
    error.details = err.details;
  }
  res.status(status).json({ error });
});

export default app;
