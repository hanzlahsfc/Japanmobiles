import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Include the self-hosted Oxford wordmark font so labels keep their
        // typeface offline.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,ttf,webmanifest}'],
      },
      manifest: {
        name: 'Japan Mobiles & Accessories',
        short_name: 'Japan Mobiles',
        description: 'Shop billing, simplified — Urdu/English POS for Pakistan',
        lang: 'ur',
        dir: 'rtl',
        start_url: '/',
        display: 'standalone',
        background_color: '#f8fafc',
        theme_color: '#334155',
        icons: [
          { src: '/japan-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/japan-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/japan-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
