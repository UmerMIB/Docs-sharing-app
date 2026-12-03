import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';

const envPath = path.resolve(import.meta.dirname, '../../.env');
try {
  process.loadEnvFile(envPath);
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
}

const isTest = process.env.NODE_ENV === 'test';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: isTest ? z.string().min(1).optional() : z.string().min(1),
  JWT_SECRET: isTest ? z.string().min(16).optional() : z.string().min(16),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`);
  console.error('Invalid environment configuration:', issues.join('; '));
  process.exit(1);
}

export const config = {
  NODE_ENV: parsed.data.NODE_ENV,
  PORT: parsed.data.PORT,
  MONGODB_URI: parsed.data.MONGODB_URI,
  JWT_SECRET: parsed.data.JWT_SECRET ?? crypto.randomBytes(32).toString('hex'),
};

const seedPasswordSchema = z.string().min(8, 'SEED_PASSWORD must be at least 8 characters');

/**
 * Reads and validates SEED_PASSWORD from process.env on demand for seeding.
 */
export function getSeedPassword() {
  const result = seedPasswordSchema.safeParse(process.env.SEED_PASSWORD);
  if (!result.success) {
    throw new Error(result.error.issues.map((i) => i.message).join('; '));
  }
  return result.data;
}

export default config;
