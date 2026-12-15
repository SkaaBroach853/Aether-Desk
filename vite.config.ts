import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  root: 'apps/desktop',
  base: './',
  plugins: [
    {
      name: 'aether-development-csp',
      apply: 'serve',
      transformIndexHtml(html) {
        // React Refresh needs a preamble in development. Packaged builds keep the strict CSP.
        return html
          .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
          .replace(
            "connect-src 'self'",
            "connect-src 'self' ws://127.0.0.1:5173 http://127.0.0.1:5173",
          );
      },
    },
    react(),
    tailwindcss(),
  ],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1000 },
});
