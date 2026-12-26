import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const cli = createRequire(import.meta.url).resolve('prisma/build/index.js');
const schema = 'prisma/schema.prisma';
const baseline = '0001_baseline';
const db = new PrismaClient();

function prisma(args, capture = false, env = process.env) {
  const run = spawnSync(process.execPath, [cli, ...args], {
    env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`Prisma ${args.slice(0, 2).join(' ')} exited with ${run.status}`);
  return run.stdout?.trim().replaceAll('\r\n', '\n');
}

try {
  const tables = await db.$queryRaw`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema()
  `;
  if (tables.length && !tables.some(row => row.tablename === '_prisma_migrations')) {
    // Adopt an existing db-push installation only when it exactly matches the
    // baseline. Future releases with schema changes require explicit baselining.
    const ddl = prisma(['migrate', 'diff', '--from-empty', '--to-schema-datamodel', schema, '--script'], true, {
      ...process.env, DATABASE_URL: 'postgresql://localhost/unused?schema=public',
    });
    const expected = readFileSync(`prisma/migrations/${baseline}/migration.sql`, 'utf8').trim().replaceAll('\r\n', '\n');
    if (ddl !== expected) throw new Error('Baseline this database with its matching release before upgrading.');
    prisma(['migrate', 'diff', '--from-schema-datasource', schema, '--to-schema-datamodel', schema, '--exit-code']);
    prisma(['migrate', 'resolve', '--applied', baseline]);
  }
} finally {
  await db.$disconnect();
}
prisma(['migrate', 'deploy']);
