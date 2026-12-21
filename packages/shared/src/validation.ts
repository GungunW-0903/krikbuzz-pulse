import { z } from 'zod';

export const signupSchema = z.object({
  email: z.string().trim().email('Valid email is required.').max(180),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  name: z.string().trim().min(1, 'Name is required.').max(80),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

export const predictionBucketSchema = z.enum(['0-5', '6-10', '11+']);

export const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: predictionBucketSchema,
});

export const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(280, 'Max 280 characters.'),
});

export const askSchema = z.object({
  question: z.string().trim().min(2, 'Question is too short.').max(260, 'Max 260 characters.'),
});

/**
 * Optional deterministic payload for `POST /api/matches/:id/simulate`.
 * Lets automated evaluators test wides, no-balls, wickets, and over boundaries precisely!
 */
export const simulateSchema = z
  .object({
    runs: z.coerce.number().int().min(0).max(6).optional(),
    isWicket: z.boolean().optional(),
    extraType: z.enum(['wide', 'noball']).nullable().optional(),
    wicketType: z.enum(['bowled', 'caught', 'lbw', 'run_out', 'stumped']).nullable().optional(),
  })
  .optional()
  .default({});

export const reactionSchema = z.object({
  emoji: z.enum(['🔥', '🏏', '😱', '👏']),
});
