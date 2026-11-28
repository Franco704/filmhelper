/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Evita sumar @types/node solo por esta variable.
declare const process: { env: Record<string, string | undefined> }

export default defineConfig({
  // GitHub Pages sirve el sitio en /<repo>/; en Cloudflare Pages o local queda en /.
  base: process.env.BASE_PATH ?? '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'FilmHelper',
        short_name: 'FilmHelper',
        description: 'Preproducción y rodaje de largometrajes',
        lang: 'es',
        theme_color: '#14161a',
        background_color: '#14161a',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // La tipografía del guion tiene que estar disponible sin internet.
        runtimeCaching: [{
          urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/,
          handler: 'CacheFirst',
          options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
        }],
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts'] },
})
