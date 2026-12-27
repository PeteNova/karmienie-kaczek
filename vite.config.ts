import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { version } from './package.json';

export default defineConfig({
  // Ścieżki względne: gra działa z korzenia domeny i z podkatalogu (GitHub Pages).
  base: './',
  // Numer wersji na ekranie ładowania pochodzi z package.json (bez końcowego .0, np. 2.2).
  plugins: [{ name: 'wersja', transformIndexHtml: (html) => html.replaceAll('%WERSJA%', version.replace(/\.0$/, '')) }, VitePWA({
    // Nowa wersja wchodzi po zamknięciu gry, nigdy w trakcie zabawy.
    registerType: 'prompt',
    injectRegister: 'script',
    includeAssets: ['icons/*.png'],
    workbox: {
      globPatterns: ['**/*.{js,html,glb,jpg,mp3,png,webp,json}'],
      // Dawna samica służy już tylko warsztatowi (lab.html), więc gra nie pobiera jej na zapas.
      globIgnores: ['**/duck_female.glb', '**/duck_rigged.glb', '**/back.webp'],
      maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    },
    manifest: {
      name: 'Duck Feeding Simulator',
      short_name: 'Duck Feeding',
      lang: 'pl',
      start_url: './',
      display: 'fullscreen',
      orientation: 'any',
      background_color: '#243a2a',
      theme_color: '#2f7d86',
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
  })],
});
