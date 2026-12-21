import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { loginSchema, signupSchema, type PublicUser } from '@krikbuzz/shared';
import { pool } from '../db/pool.js';
import { requireAuth, signJwt } from '../middleware/auth.js';

export const authRouter = Router();

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: 'fan' | 'admin';
}

const toPublic = (r: UserRow): PublicUser => ({
  id: r.id,
  email: r.email,
  name: r.name,
  role: r.role,
});

// POST /api/auth/signup — ALWAYS hardcodes role: "fan" (ignores any role sent in body!)
authRouter.post('/signup', async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid signup payload.', details: parsed.error.flatten().fieldErrors });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;

    try {
      const created = await pool.query<UserRow>(
        `INSERT INTO users (id, email, name, password_hash, role)
         VALUES ($1, $2, $3, $4, 'fan')
         RETURNING id, email, name, password_hash, role`,
        [id, email, parsed.data.name, passwordHash]
      );
      const user = toPublic(created.rows[0]);
      res.status(201).json({ token: signJwt(user), user });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login payload.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const found = await pool.query<UserRow>(
      'SELECT id, email, name, password_hash, role FROM users WHERE email = $1',
      [email]
    );
    if (found.rowCount === 0) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const ok = await bcrypt.compare(parsed.data.password, found.rows[0].password_hash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const user = toPublic(found.rows[0]);
    res.status(200).json({ token: signJwt(user), user });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const found = await pool.query<UserRow>(
      'SELECT id, email, name, password_hash, role FROM users WHERE id = $1',
      [req.user!.sub]
    );
    if (found.rowCount === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: toPublic(found.rows[0]) });
  } catch (err) {
    next(err);
  }
});
