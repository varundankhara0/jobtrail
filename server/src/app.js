import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import mongoose from 'mongoose';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import applicationRoutes from './routes/application.routes.js';
import authRoutes from './routes/auth.routes.js';

// Slows down password guessing on the auth endpoints.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { error: { message: 'Too many attempts, please try again later' } },
});

/** Builds the Express app without starting a server, so tests can use it directly. */
export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.clientOrigin }));
  app.use(express.json({ limit: '100kb' }));
  if (env.nodeEnv === 'development') app.use(morgan('dev'));

  app.get('/api/health', (_req, res) => {
    const db = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    res.json({ status: 'ok', db });
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/applications', applicationRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
