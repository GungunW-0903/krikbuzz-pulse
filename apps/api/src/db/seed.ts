import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createDemoMatchMeta } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { pool } from './pool.js';
import { runMigrations } from './migrate.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Seeds the fictionalized `demo` match (Mumbai Mavericks vs Bengaluru Blazers),
 * the admin account (ONLY from ADMIN_EMAIL / ADMIN_PASSWORD env vars), and a demo fan account.
 */
export async function seedDatabase(): Promise<void> {
  const meta = createDemoMatchMeta(env.MAX_OVERS_PER_INNINGS);

  await pool.query(
    `INSERT INTO matches (id, title, venue, team_a, team_a_short, team_b, team_b_short, overs_limit, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'live')
     ON CONFLICT (id) DO NOTHING`,
    [
      meta.id,
      meta.title,
      meta.venue,
      meta.teamA.name,
      meta.teamA.short,
      meta.teamB.name,
      meta.teamB.short,
      meta.oversLimit,
    ]
  );

  const adminHash = await bcrypt.hash(env.ADMIN_PASSWORD, 10);
  await pool.query(
    `INSERT INTO users (id, email, name, password_hash, role)
     VALUES ($1, $2, $3, $4, 'admin')
     ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = 'admin'`,
    [`usr_${crypto.randomUUID().slice(0, 12)}`, env.ADMIN_EMAIL.toLowerCase(), env.ADMIN_NAME, adminHash]
  );

  const fanHash = await bcrypt.hash(env.DEMO_FAN_PASSWORD, 10);
  await pool.query(
    `INSERT INTO users (id, email, name, password_hash, role)
     VALUES ($1, $2, $3, $4, 'fan')
     ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash`,
    [`usr_${crypto.randomUUID().slice(0, 12)}`, env.DEMO_FAN_EMAIL.toLowerCase(), env.DEMO_FAN_NAME, fanHash]
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => seedDatabase())
    .then(() => {
      console.log(`[seed] Seeded match id="demo", admin=${env.ADMIN_EMAIL}, fan=${env.DEMO_FAN_EMAIL}`);
      return pool.end();
    })
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exit(1);
    });
}
