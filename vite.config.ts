import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['velt-coin-192.png', 'velt-coin-512.png', 'velt-coin-maskable-512.png', 'velt-coin-apple.png'],
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      manifest: {
        name: 'Velt — Finanzas Personales',
        short_name: 'Velt',
        description: 'Controla tu salario, gastos fijos, presupuestos y ahorro para inversión en un único hub conectado.',
        theme_color: '#070a10',
        background_color: '#070a10',
        display: 'standalone',
        orientation: 'any',
        lang: 'es',
        icons: [
          {
            src: 'velt-coin-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'velt-coin-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'velt-coin-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
})
