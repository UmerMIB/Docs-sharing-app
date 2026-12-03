import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config.js';
import authRouter from './routes/auth.js';
import documentsRouter from './routes/documents.js';
import docExtrasRouter from './routes/docExtras.js';
import { errorHandler } from './middleware/error.js';

export const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', authRouter);
app.use('/api/docs', documentsRouter);
app.use('/api/docs', docExtrasRouter);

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

app.use(errorHandler);

export default app;
