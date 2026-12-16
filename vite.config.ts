import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { realpathSync } from 'node:fs';

// `base` must match the GitHub Pages repo name (e.g. /teachdesk/).
// For Netlify or a custom domain, set BASE_PATH=/ when building.
const base = process.env.BASE_PATH ?? './';

export default defineConfig({
  base,
  // Use the real on-disk path so builds work even if the folder is reached via a redirected path on Windows.
  root: realpathSync.native(process.cwd()),
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'splash/*.png', 'fonts/*'],
      manifest: {
        name: 'TeachDesk',
        short_name: 'TeachDesk',
        description: 'Offline classroom assistant for ESL English teachers',
        theme_color: '#0f766e',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache everything so the app opens with no internet at all.
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,ttf,xlsx}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
});
