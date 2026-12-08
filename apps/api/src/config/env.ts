import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

const candidates = [
  path.resolve(__dirname, '../../.env'),
  path.resolve(process.cwd(), 'apps/api/.env'),
  path.resolve(process.cwd(), '.env'),
];
for (const p of candidates) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_URL: z.string().default('http://localhost:3000'),
  PUBLIC_API_URL: z.string().default('http://localhost:4000'),
  APP_TIMEZONE: z.string().default('Asia/Kolkata'),
  LOG_LEVEL: z.string().default('info'),

  DATABASE_URL: z.string().optional().default(''),
  DIRECT_URL: z.string().optional().default(''),
  SUPABASE_CA_CERT_PATH: z.string().optional().default('apps/api/certs/prod-ca-2021.crt'),
  REDIS_URL: z.string().optional().default('redis://localhost:6379'),
  REDIS_KEY_PREFIX: z.string().default('clientsphere:'),
  JOB_PROCESSING_MODE: z.enum(['bullmq', 'postgres_outbox']).default('postgres_outbox'),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(2),
  JOB_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),

  JWT_ACCESS_SECRET: z.string().min(16).default('dev-access-secret-change-in-production-0001'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-refresh-secret-change-in-production-0002'),
  COOKIE_SECRET: z.string().min(16).default('dev-cookie-secret-change-in-production-0003'),
  CSRF_SECRET: z.string().min(16).default('dev-csrf-secret-change-in-production-0004'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  INVITATION_TTL_HOURS: z.coerce.number().int().positive().default(48),

  PYTHON_SERVICE_URL: z.string().default('http://localhost:8000'),
  INTERNAL_SERVICE_TOKEN: z.string().default('dev-internal-service-token'),
  PYTHON_REQUEST_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(30),

  EMAIL_PROVIDER: z.string().default('brevo'),
  BREVO_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('noreply@clientsphere.example.com'),
  EMAIL_FROM_NAME: z.string().default('ClientSphere'),
  EMAIL_TEST_RECIPIENT: z.string().optional().default(''),
  EMAIL_DAILY_LIMIT: z.coerce.number().int().positive().default(250),
  BREVO_WEBHOOK_SECRET: z.string().optional().default(''),

  PAYMENTS_ENABLED: z.string().default('false'),
  RAZORPAY_MODE: z.string().default('test'),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  AI_ENABLED: z.string().default('true'),
  AI_PROVIDER: z.enum(['mock', 'openai_compatible', 'ollama']).default('mock'),
  AI_BASE_URL: z.string().optional().default(''),
  AI_API_KEY: z.string().optional().default(''),
  AI_MODEL: z.string().default('gpt-4o-mini'),
  AI_EMBEDDING_PROVIDER: z.enum(['mock', 'openai_compatible']).default('mock'),
  AI_EMBEDDING_DIMENSION: z.coerce.number().int().default(384),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().default(800),
  AI_TIMEOUT_SECONDS: z.coerce.number().int().default(30),
  AI_MAX_AGENT_STEPS: z.coerce.number().int().default(8),
  AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().default(100),
  AI_ALLOW_PAID_PROVIDER: z.string().default('false'),
  AI_PROMPT_VERSION: z.string().default('v1'),

  TELEPHONY_WEBHOOK_SECRET: z.string().default('dev-telephony-secret'),
  INTEGRATION_KEY_SECRET: z.string().default('dev-integration-hmac-secret'),
  CALENDAR_PROVIDER: z.string().default('sandbox'),
  DEMO_RESTRICT_EXTERNAL_RECIPIENTS: z.string().default('true'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
  throw new Error('SECURITY VIOLATION: Live Razorpay keys (rzp_live_) are strictly forbidden in ClientSphere.');
}
