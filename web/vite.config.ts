import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { readOwnerUid } from '../scripts/owner-uid.mjs';

/** Manifest colours take the value of --bg (TDD §10). */
const BG = '#0A0A0B';

const FIREBASE_KEYS = [
  'API_KEY',
  'AUTH_DOMAIN',
  'PROJECT_ID',
  'STORAGE_BUCKET',
  'MESSAGING_SENDER_ID',
  'APP_ID',
].map((k) => `VITE_FIREBASE_${k}`);

/** A live build without the Firebase config would deploy a broken app: stop early. */
function requireFirebaseEnv(mode: string) {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_');
  const missing = FIREBASE_KEYS.filter((k) => !env[k]);
  if (missing.length) {
    throw new Error(
      `Missing ${missing.join(', ')}. Copy web/.env.example to web/.env.production and fill it in.`,
    );
  }
}

export default defineConfig(({ mode, command }) => {
  if (command === 'build' && mode !== 'emulator') requireFirebaseEnv(mode);
  return {
    resolve: {
      alias: {
        '@mimmo/shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
      },
    },
    define: {
      // Not a secret: the uid only identifies the owner. Security is in the rules.
      __OWNER_UID__: JSON.stringify(readOwnerUid({ local: mode === 'emulator' })),
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
        manifest: {
          name: 'Mimmo',
          short_name: 'Mimmo',
          description: 'Your second brain',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: BG,
          theme_color: BG,
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'maskable-icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // App shell only (FR-5): data always needs a connection.
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
          navigateFallback: '/index.html',
          // Never let the service worker answer Firebase's sign-in handler
          // (/__/auth/...) or the API: redirect sign-in breaks otherwise.
          navigateFallbackDenylist: [/^\/__\//, /^\/api\//],
        },
      }),
    ],
    // 127.0.0.1 (not localhost) keeps the app on the same site as the Auth
    // emulator, so the redirect sign-in hand-back works locally like it does live.
    server: { host: '127.0.0.1', port: 5173 },
  };
});
