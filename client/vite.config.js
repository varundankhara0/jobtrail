import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development the React app calls /api/... on its own origin and Vite
    // forwards those requests to the Express server, so no CORS setup is needed.
    proxy: { '/api': process.env.API_PROXY_TARGET || 'http://localhost:5000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
  },
});
