import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';
import path from 'path';
import {defineConfig} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseEmulatorProxy = process.env.VITE_USE_FIREBASE_EMULATORS === 'true' &&
  process.env.VITE_FIREBASE_EMULATOR_PROXY === 'true';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    define: {
      __PCA_VERCEL_PREVIEW__: JSON.stringify(process.env.VERCEL_ENV === 'preview'),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      ...(firebaseEmulatorProxy ? {
        proxy: {
          '/google.firestore.v1.Firestore': 'http://127.0.0.1:8189',
          '/identitytoolkit.googleapis.com': 'http://127.0.0.1:9099',
          '/securetoken.googleapis.com': 'http://127.0.0.1:9099',
          '/v0': 'http://127.0.0.1:9199',
          '/upload/storage/v1': 'http://127.0.0.1:9199',
        },
      } : {}),
    },
  };
});
