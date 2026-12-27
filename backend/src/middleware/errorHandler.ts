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
  next: NextFunction
): void {
  if (res.headersSent || res.destroyed) return next(err);
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.flatten().fieldErrors,
    });
    return;
  }

  // Handle Express JSON parser SyntaxError (sets `status: 400`, not `statusCode`)
  if (err instanceof SyntaxError && (err as { status?: number }).status === 400) {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }

  // Handle known Prisma constraint / lookup errors cleanly
  const prismaCode = (err as { code?: string })?.code;
  if (prismaCode === 'P2002') {
    res.status(409).json({ error: 'Resource already exists (unique constraint conflict).' });
    return;
  }
  if (prismaCode === 'P2025') {
    res.status(404).json({ error: 'Requested resource not found.' });
    return;
  }
  if (prismaCode === 'P2003') {
    const field = String((err as { meta?: { field_name?: string } })?.meta?.field_name ?? '');
    if (field.includes('userId')) {
      res.status(401).json({ error: 'Account no longer exists. Please sign in again.' });
      return;
    }
    res.status(404).json({ error: 'Referenced resource not found.' });
    return;
  }

  const rawStatus =
    (err as { statusCode?: number; status?: number })?.statusCode ??
    (err as { status?: number })?.status ??
    500;
  const statusCode = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  const message = err instanceof Error ? err.message : 'Internal server error';

  if (statusCode >= 500) {
    logError('http', message, { stack: err instanceof Error ? err.stack : undefined });
  }

  res.status(statusCode).json({
    error: statusCode >= 500 ? 'Internal server error' : message,
  });
}
