import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, Plugin } from 'vite';

const APP_BUILD_ID = new Date().toISOString();

function versionManifestPlugin(): Plugin {
  const payload = JSON.stringify({ buildId: APP_BUILD_ID, builtAt: APP_BUILD_ID });
  return {
    name: 'version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(payload);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), versionManifestPlugin()],
    define: {
      'import.meta.env.VITE_APP_BUILD_ID': JSON.stringify(APP_BUILD_ID),
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'firebase-vendor';
            }
            if (
              id.includes('node_modules/jspdf') ||
              id.includes('node_modules/html2canvas-pro') ||
              id.includes('node_modules/html-to-image')
            ) {
              return 'pdf-vendor';
            }
          },
        },
      },
    },
  };
});

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/BMRclasslog/' : '/',
  plugins: [react()],
});
