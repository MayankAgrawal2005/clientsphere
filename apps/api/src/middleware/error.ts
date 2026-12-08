import { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import { metrics } from '../lib/metrics';
import { logger } from '../lib/logger';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  const reqId = (req.headers['x-request-id'] as string) || crypto.randomUUID();
  req.requestId = reqId;
  res.setHeader('x-request-id', reqId);

  res.on('finish', () => {
    const duration = Date.now() - start;
    metrics.recordRequest(duration, res.statusCode >= 500);
  });

  next();
}

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
  }
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
        requestId: req.requestId,
      },
    });
  }

  logger.error({ err, requestId: req.requestId }, 'Unhandled API error');
  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred. Please try again.',
      requestId: req.requestId,
    },
  });
}
