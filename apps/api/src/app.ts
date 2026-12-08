import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { csrfProtect } from './middleware/auth';
import { errorHandler, requestContextMiddleware } from './middleware/error';
import { openApiSpec } from './docs/openapi';
import { authRouter } from './routes/auth.routes';
import { staffRouter } from './routes/staff.routes';
import { leadsRouter } from './routes/leads.routes';
import { contactsRouter } from './routes/contacts.routes';
import { companiesRouter } from './routes/companies.routes';
import { opportunitiesRouter } from './routes/opportunities.routes';
import { tasksRouter } from './routes/tasks.routes';
import { quotationsRouter } from './routes/quotations.routes';
import { supportRouter } from './routes/support.routes';
import { campaignsRouter } from './routes/campaigns.routes';
import { automationsRouter } from './routes/automations.routes';
import { integrationsRouter } from './routes/integrations.routes';
import { reportsRouter } from './routes/reports.routes';
import { aiRouter } from './routes/ai.routes';
import { webhooksRouter } from './routes/webhooks.routes';
import { superAdminRouter } from './routes/super-admin.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(requestContextMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: env.FRONTEND_URL.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(cookieParser(env.COOKIE_SECRET));

  // Capture rawBody for Razorpay webhook HMAC verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  app.get('/health/live', (_req, res) => {
    res.json({ status: 'ok', service: 'clientsphere-api', timestamp: new Date().toISOString() });
  });

  app.get('/health/ready', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ready', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'unavailable', database: 'disconnected' });
    }
  });

  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Webhooks (verified by provider signatures, not user CSRF)
  app.use('/api/v1/webhooks', webhooksRouter);

  // CSRF protection for cookie-authenticated state-changing requests
  app.use('/api/v1', csrfProtect);

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/staff', staffRouter);
  app.use('/api/v1/leads', leadsRouter);
  app.use('/api/v1/contacts', contactsRouter);
  app.use('/api/v1/companies', companiesRouter);
  app.use('/api/v1/opportunities', opportunitiesRouter);
  app.use('/api/v1', tasksRouter);
  app.use('/api/v1/quotations', quotationsRouter);
  app.use('/api/v1/support', supportRouter);
  app.use('/api/v1', campaignsRouter);
  app.use('/api/v1/automations', automationsRouter);
  app.use('/api/v1/integrations', integrationsRouter);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/ai', aiRouter);
  app.use('/api/v1/super-admin', superAdminRouter);

  app.use(errorHandler);
  return app;
}
