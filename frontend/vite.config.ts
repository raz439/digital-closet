import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The local ML server, and Caddy, which forwards /api to the FastAPI backend.
// Going through Caddy keeps local requests on the same path as the deployed app.
const ML_SERVER_URL = 'http://127.0.0.1:8001';
const BACKEND_URL = 'http://127.0.0.1:8080';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The shared taxonomy lives outside the frontend folder.
    fs: { allow: ['.', '../taxonomy'] },
    proxy: {
      '/api/v1': {
        target: BACKEND_URL,
        changeOrigin: true,
      },
      '/api/category-prediction': {
        target: ML_SERVER_URL,
        changeOrigin: true,
      },
      '/api/color-prediction': {
        target: ML_SERVER_URL,
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
