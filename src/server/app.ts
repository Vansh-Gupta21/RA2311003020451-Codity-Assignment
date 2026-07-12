import { prisma } from '../shared/db';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth.routes';
import orgRoutes from './routes/orgs.routes';
import projectRoutes from './routes/projects.routes';
import queueRoutes from './routes/queues.routes';
import jobRoutes from './routes/jobs.routes';
import workerRoutes from './routes/workers.routes';
import metricsRoutes from './routes/metrics.routes';
import scheduledJobRoutes from './routes/scheduledJobs.routes';
import dlqRoutes from './routes/dlq.routes';
import sseRoutes from './routes/sse.routes';

const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: { title: 'Codity Job Scheduler API', version: '1.0.0', description: 'Distributed Job Scheduler REST API' },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: [],
};

export function createApp() {
  const app = express();

  // Security
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PATCH', 'DELETE', 'PUT'] }));

  // Body parsing
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Rate limiting
  const limiter = rateLimit({ windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false });
  app.use('/api/', limiter);

  // Swagger docs
  const swaggerSpec = swaggerJsdoc(swaggerOptions);
  app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'Codity API Docs',
  }));

  // API routes
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/orgs', orgRoutes);
  app.use('/api/v1/projects', projectRoutes);
  app.use('/api/v1/queues', queueRoutes);
  app.use('/api/v1/jobs', jobRoutes);
  app.use('/api/v1/workers', workerRoutes);
  app.use('/api/v1/metrics', metricsRoutes);
  app.use('/api/v1/scheduled-jobs', scheduledJobRoutes);
  app.use('/api/v1/dlq', dlqRoutes);
  app.use('/api/v1/events', sseRoutes);

  // Health check
  app.get('/health', (_req, res) => res.json({ ok: true, ts: new Date() }));

  // Global error handler (must be last)
  app.use(errorHandler);

  return app;
}
