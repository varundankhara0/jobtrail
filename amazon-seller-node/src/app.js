import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { ROOT } from './config/env.js';
import { readSession, requireAuth, requirePageAuth } from './middleware/auth.js';
import { apiNotFound, errorHandler } from './middleware/errorHandler.js';
import ads from './routes/ads.js';
import auth from './routes/auth.js';
import dashboard from './routes/dashboard.js';
import insights from './routes/insights.js';
import inventory from './routes/inventory.js';
import orders from './routes/orders.js';
import products from './routes/products.js';
import profit from './routes/profit.js';
import purchaseOrders from './routes/purchaseOrders.js';
import returns from './routes/returns.js';

const publicDir = path.join(ROOT, 'public');
const page = (name) => path.join(publicDir, name);

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'], // Chart.js
          imgSrc: ["'self'", 'data:', 'https:', 'http:'], // product photos by URL
          upgradeInsecureRequests: null, // the app runs on plain http://localhost
        },
      },
      strictTransportSecurity: false,
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // ---- API ----
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auth', auth);
  app.use('/api', requireAuth);
  app.use('/api/dashboard', dashboard);
  app.use('/api/products', products);
  app.use('/api/inventory', inventory);
  app.use('/api/purchase-orders', purchaseOrders);
  app.use('/api/orders', orders);
  app.use('/api/returns', returns);
  app.use('/api/ads', ads);
  app.use('/api/profit', profit);
  app.use('/api/insights', insights);
  app.use('/api', apiNotFound);

  // ---- Pages: only the login page and its assets are public ----
  app.use('/css', express.static(path.join(publicDir, 'css')));
  app.get('/favicon.svg', (_req, res) => res.sendFile(page('favicon.svg')));
  app.get('/js/login.js', (_req, res) => res.sendFile(page('js/login.js')));
  app.get('/login', (req, res) => (readSession(req) ? res.redirect('/') : res.sendFile(page('login.html'))));
  app.use(requirePageAuth);
  app.use(express.static(publicDir));
  app.use((_req, res) => res.redirect('/'));

  app.use(errorHandler);
  return app;
}
