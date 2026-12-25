import type { Request, Response, NextFunction } from 'express';
import { verifyToken, type AuthTokenPayload } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const parts = header.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1].trim() || null;
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload) req.user = payload;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Provide Authorization: Bearer <token>.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired token.' });
    return;
  }
  req.user = payload;
  next();
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin role required for this action.' });
    return;
  }
  try {
    // Re-check current DB role so a demoted or deleted admin's existing JWT cannot mutate match state.
    const current = await prisma.user.findUnique({ where: { id: req.user.sub }, select: { role: true } });
    if (!current || current.role !== 'admin') {
      res.status(403).json({ error: 'Admin role required for this action.' });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}
