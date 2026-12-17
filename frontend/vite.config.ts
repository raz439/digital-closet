import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const IMGLY_MAX_WASM_THREADS = 4;

const crossOriginIsolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

const capImglyWasmThreads = () => ({
  name: 'cap-imgly-wasm-threads',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!id.replace(/\\/g, '/').includes('@imgly/background-removal/dist/index.mjs')) return null;

    const assignment = 'ort2.env.wasm.numThreads = maxNumThreads();';
    if (!code.includes(assignment)) {
      throw new Error('Could not apply the IMG.LY WASM thread cap.');
    }

    return code.replace(
      assignment,
      `ort2.env.wasm.numThreads = Math.min(${IMGLY_MAX_WASM_THREADS}, maxNumThreads());`,
    );
  },
});

// The local ML server, and Caddy, which forwards /api to the FastAPI backend.
// Going through Caddy keeps local requests on the same path as the deployed app.
const ML_SERVER_URL = 'http://127.0.0.1:8001';
const BACKEND_URL = 'http://127.0.0.1:8080';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), capImglyWasmThreads()],
  server: {
    headers: crossOriginIsolationHeaders,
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
  preview: {
    headers: crossOriginIsolationHeaders,
  },
  optimizeDeps: {
    exclude: ['lucide-react', '@imgly/background-removal'],
  },
});
