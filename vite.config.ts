import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'path';
import {defineConfig, Plugin} from 'vite';

const offlinePrecachePlugin: Plugin = {
  name: 'caral-offline-precache',
  apply: 'build',
  writeBundle(outputOptions) {
    const outputDirectory = outputOptions.dir || path.resolve(__dirname, 'dist');
    const assetsDirectory = path.join(outputDirectory, 'assets');
    const serviceWorkerPath = path.join(outputDirectory, 'sw.js');
    if (!existsSync(assetsDirectory) || !existsSync(serviceWorkerPath)) return;

    const assets = readdirSync(assetsDirectory)
      .filter((file) => /\.(?:js|css|woff2?)$/.test(file))
      .map((file) => `/assets/${file}`);
    const serviceWorker = readFileSync(serviceWorkerPath, 'utf8')
      .replace('const BUILD_ASSETS = [];', `const BUILD_ASSETS = ${JSON.stringify(assets)};`);
    writeFileSync(serviceWorkerPath, serviceWorker);
  },
};

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), offlinePrecachePlugin],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
