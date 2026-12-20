import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { createApp } from './app.js';

async function start() {
  try {
    await connectDB(env.mongoUri);
    console.log('Connected to MongoDB');
  } catch (err) {
    console.error(`Could not connect to MongoDB at ${env.mongoUri}: ${err.message}`);
    process.exit(1);
  }

  const server = createApp().listen(env.port, () => {
    console.log(`API listening on http://localhost:${env.port}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
