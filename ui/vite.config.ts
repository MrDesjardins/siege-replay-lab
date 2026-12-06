import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The UI always talks to /api on its own origin. `npm run dev` proxies that
// path to the local Python service; a production build is served by the same
// loopback origin as the API.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8765',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
