import 'dotenv/config';
import { z } from 'zod';

const DEV_JWT_DEFAULT = 'dev-only-jwt-secret-change-me-in-prod';

const DEV_ADMIN_PASSWORD = 'Admin@Krikbuzz2026!';

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(4000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    INSTANCE_ID: z.string().default('api-1'),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters').default(DEV_JWT_DEFAULT),
    JWT_EXPIRES_IN: z.string().default('7d'),
    DATABASE_URL: z.string().min(1).default('postgresql://postgres:postgres@localhost:5432/krikbuzz?schema=public'),
    REDIS_URL: z.string().optional().default(''),
    GEMINI_API_KEY: z.string().optional().default(''),
    GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
    VAPID_PUBLIC_KEY: z.string().optional().default(''),
    VAPID_PRIVATE_KEY: z.string().optional().default(''),
    VAPID_SUBJECT: z.string().default('mailto:admin@krikbuzz.live'),
    ENABLE_SIMULATOR: z
      .string()
      .optional()
      .default('true')
      .transform((v) => v.toLowerCase() !== 'false' && v !== '0'),
    SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(1000).max(3000).default(2500),
    // Keep a rolling window of demo deliveries so free-tier Postgres never fills up (0 = disable pruning).
    BALL_RETENTION_MAX: z.coerce.number().int().min(0).default(25_000),
    MAX_OVERS_PER_INNINGS: z.coerce.number().int().min(2).max(20).default(5),
    ADMIN_EMAIL: z.string().email().default('admin@krikbuzz.live'),
    ADMIN_PASSWORD: z.string().min(8).default(DEV_ADMIN_PASSWORD),
    ADMIN_NAME: z.string().default('Match Director'),
    DEMO_FAN_EMAIL: z.string().email().default('fan@krikbuzz.live'),
    DEMO_FAN_PASSWORD: z.string().min(8).default('Fan@Krikbuzz2026!'),
    DEMO_FAN_NAME: z.string().default('Rohit Fan'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && data.ADMIN_PASSWORD === DEV_ADMIN_PASSWORD) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ADMIN_PASSWORD'],
        message: 'Set a private admin password before starting production.' });
    }
    if (data.NODE_ENV === 'production' && data.JWT_SECRET === DEV_JWT_DEFAULT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be explicitly set to a strong random secret in production.',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGIN.split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
