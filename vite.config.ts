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
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
