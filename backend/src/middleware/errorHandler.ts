import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logError } from '../lib/logger.js';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.flatten().fieldErrors,
    });
    return;
  }

  const statusCode = (err as { statusCode?: number })?.statusCode ?? 500;
  const message = err instanceof Error ? err.message : 'Internal server error';

  if (statusCode >= 500) {
    logError('http', message, { stack: err instanceof Error ? err.stack : undefined });
  }

  res.status(statusCode).json({
    error: statusCode >= 500 ? 'Internal server error' : message,
  });
}
