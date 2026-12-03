import { ZodError } from 'zod';
import { config } from '../config.js';

export class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

function normalizeError(err) {
  if (err instanceof AppError) {
    return { status: err.status, message: err.message, details: err.details };
  }
  if (err instanceof ZodError || err?.name === 'ZodError') {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return { status: 400, message: 'Validation failed', details };
  }
  if (err?.name === 'MulterError') {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'File exceeds 2 MB limit' : err.message;
    return { status: 400, message };
  }
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return { status: 400, message: 'Invalid JSON payload' };
  }
  if (err?.name === 'CastError') {
    return { status: 404, message: 'Not found' };
  }
  const status = err?.status || err?.statusCode || 500;
  return { status, message: err?.message || 'Internal server error', details: err?.details };
}

/**
 * Central Express error middleware formatting all errors as { error: { message, details? } }.
 */
export function errorHandler(err, _req, res, _next) {
  const { status, message, details } = normalizeError(err);
  const isProd = config.NODE_ENV === 'production';

  if (status >= 500 && config.NODE_ENV !== 'test') {
    console.error(err);
  }

  const safeMessage = status >= 500 && isProd ? 'Internal server error' : message;
  const error = { message: safeMessage };
  if (details && (!isProd || status < 500)) {
    error.details = details;
  }

  res.status(status).json({ error });
}
