import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

/** Clickjacking guard for dev and preview; production gets its full policy from deploy/Caddyfile. */
const NO_FRAMING = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
};

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [
    // Absolute image paths are files in public/, not modules: importing them breaks Vitest on Windows.
    vue({ template: { transformAssetUrls: { includeAbsolute: false } } }),
    tailwindcss(),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    headers: NO_FRAMING,
    // As in production: links such as /api/docs work on the address of the game.
    proxy: { '/api/': process.env['API_PROXY_TARGET'] ?? 'http://localhost:3000' },
    watch: {
      usePolling: true,
    },
  },
  preview: { headers: NO_FRAMING },
  // The second build (`--ssr`) is only the tool that prerenders the public pages into dist.
  build: isSsrBuild
    ? { outDir: 'node_modules/.prerender', copyPublicDir: false }
    : { outDir: 'dist', sourcemap: true, ssrManifest: true },
}));
