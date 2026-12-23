import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Rutas relativas: funciona igual en la raíz de un dominio y en una subcarpeta de GitHub Pages.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icono.svg', 'apple-touch-icon.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'], cleanupOutdatedCaches: true },
      manifest: {
        name: 'Ajedrez paso a paso',
        short_name: 'Ajedrez',
        description: 'Aprende ajedrez desde cero, a tu ritmo y sin conexión.',
        lang: 'es',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f3f6f4',
        theme_color: '#1f4a47',
        categories: ['education', 'games'],
        icons: [
          { src: 'icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // El guion de Stockfish busca su .wasm con el mismo nombre: los dos van sin huella en el nombre, y fuera de
        // `assets/` para que la caché sin conexión compare su contenido en cada versión.
        assetFileNames: (a) => (a.names.some((n) => n.startsWith('stockfish')) ? 'motor/[name][extname]' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
