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
    rollupOptions: {
      output: {
        manualChunks(id) {
          const path = id.replace(/\\/g, '/');
          // Keep the lazy 3D view chunks under the size warning and let the
          // shared React runtime stay cached across route changes.
          if (path.includes('/node_modules/three/build/three.core.js')) return 'three-core';
          if (path.includes('/node_modules/three/build/three.module.js')) return 'three-module';
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(path)) return 'react-vendor';
        },
      },
    },
  },
});
