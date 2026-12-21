import { createApp } from './src/app.js';
import { env } from './src/config/env.js';
import { ensureSeller } from './src/services/accountService.js';
import { closeStore, connectStore } from './src/store/index.js';

async function start() {
  await connectStore();
  await ensureSeller();
  if (env.jwtSecretIsTemporary) {
    console.warn('[auth] JWT_SECRET is empty, so logins end when the server restarts. Set it in .env');
  }

  const server = createApp().listen(env.port, (error) => {
    if (error) {
      const reason = error.code === 'EADDRINUSE' ? `Port ${env.port} is already in use. Set another PORT in .env` : error.message;
      console.error(`[server] ${reason}`);
      process.exit(1);
    }
    console.log(`[server] Amazon Seller Intelligence is running at http://localhost:${env.port}`);
  });

  const stop = () => server.close(() => closeStore().finally(() => process.exit(0)));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start().catch((error) => {
  console.error('[server] Could not start:', error.message);
  process.exit(1);
});
