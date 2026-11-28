import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { normalizeBasePath } from './config/base-path.ts';
import { runtimeAssetPattern } from './config/runtime-cache.ts';

// No CI o valor vem de BASE_PATH=/<nome-do-repositório>/ (GitHub Pages de projeto).
const base = normalizeBasePath(process.env.BASE_PATH);

export default defineConfig({
  base,
  // Os workers inline do MindAR precisam passar pelo transformador de workers do Vite.
  optimizeDeps: { exclude: ['mind-ar'] },
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'Digital Holo',
        short_name: 'Digital Holo',
        description:
          'Aponte a câmera para uma carta colecionável e veja a criatura animada em pé sobre ela, em realidade aumentada.',
        lang: 'pt-BR',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#10172a',
        theme_color: '#10172a',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      integration: {
        async beforeBuildServiceWorker({ workbox }) {
          const { globDirectory } = workbox;
          if (!globDirectory) throw new Error('Diretório do build indisponível para montar o pré-cache.');
          const html = await readFile(join(globDirectory, 'index.html'), 'utf8');
          const shellAssets = [...html.matchAll(/\b(?:src|href)="([^"]+\.(?:js|css))"/g)]
            .map(([, url]) => url)
            .filter((url) => url.startsWith(`${base}assets/`))
            .map((url) => url.slice(base.length));
          workbox.globPatterns = [...(workbox.globPatterns ?? []), ...shellAssets];
        },
      },
      workbox: {
        // beforeBuildServiceWorker inclui os chunks do HTML gerado, com os nomes desta compilação.
        // Os chunks sob demanda entram no cache de runtime quando usados.
        globPatterns: [
          'index.html',
          'registerSW.js',
          'manifest.webmanifest',
          'assets/*-*.woff2',
          'icons/*',
        ],
        // O OCR (≈ 6,7 MB no primeiro uso), o índice do catálogo e os sprites locais da Vila (≈ 100 MB, 966
        // espécies) não entram no pré-cache da instalação: são guardados só quando usados (cache em tempo de
        // execução), senão a instalação do PWA baixaria tudo isso de uma vez.
        globIgnores: ['ocr/**', 'data/**', 'sprites/**', 'art/trainers/**', 'audio/**'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Imagens remotas só entram no cache quando exibidas, com limite de armazenamento.
            urlPattern: ({ url, request }) => request.destination === 'image' &&
              ((url.hostname === 'raw.githubusercontent.com' && url.pathname.startsWith('/PokeAPI/sprites/')) ||
                (url.hostname === 'play.pokemonshowdown.com' && url.pathname.startsWith('/sprites/'))),
            handler: 'CacheFirst',
            options: { cacheName: 'pokedex-remote-sprites-v1', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 90 } },
          },
          {
            urlPattern: runtimeAssetPattern(base, 'audio/'),
            handler: 'CacheFirst',
            options: { cacheName: 'music-v1', rangeRequests: true, cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 24, maxAgeSeconds: 60 * 60 * 24 * 90 } },
          },
          {
            // Chunks com hash são imutáveis: guarda o primeiro uso sem revalidar cada navegação.
            // Isso permite tirar Vila/Arena/Pins do pré-cache sem perder o offline depois da primeira visita.
            urlPattern: runtimeAssetPattern(base, 'assets/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'app-assets-v1',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
          {
            urlPattern: runtimeAssetPattern(base, 'art/trainers/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'trainer-atlases-v1', expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 90 } },
          },
          {
            urlPattern: runtimeAssetPattern(base, 'ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'ocr-assets-v1', expiration: { maxEntries: 8 } },
          },
          {
            urlPattern: runtimeAssetPattern(base, 'data/art-index.'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'art-index-v1', expiration: { maxEntries: 4 } },
          },
          {
            urlPattern: runtimeAssetPattern(base, 'data/catalog-index.json', true),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'catalog-index-v1', expiration: { maxEntries: 1 } },
          },
          {
            // Índice pequeno do pacote incorporado; evita consultá-lo na rede a cada nova abertura da PWA.
            urlPattern: runtimeAssetPattern(base, 'data/pokeapi-sprite-manifest.json', true),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'pokeapi-sprite-manifest-v1', expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          {
            urlPattern: runtimeAssetPattern(base, 'sprites/'),
            handler: 'CacheFirst',
            // Não pré-baixar o catálogo de centenas de MB: cada sprite entra no aparelho apenas quando usado.
            options: { cacheName: 'pokemon-sprites-v2', expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 90 } },
          },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
    // Three.js é carregado sob demanda (import dinâmico); o chunk dele passa de 500 kB.
    chunkSizeWarningLimit: 900,
  },
  test: {
    pool: 'threads',
    environment: 'happy-dom',
    // Import dinâmico de SFC grande estoura os 5 s padrão em máquina carregada.
    testTimeout: 30_000,
    include: ['src/**/*.test.ts', 'config/**/*.test.ts'],
  },
});
