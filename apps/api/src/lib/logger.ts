import pino from 'pino';
import { env } from '../config/env';

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'passwordHash',
      'token',
      'refreshToken',
      'BREVO_API_KEY',
      'RAZORPAY_KEY_SECRET',
      'AI_API_KEY',
    ],
    censor: '[REDACTED]',
  },
});
