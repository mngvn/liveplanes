import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * A Content-Security-Policy for the built page, written into index.html.
 *
 * GitHub Pages cannot send response headers, so the policy travels in a
 * `<meta>` tag, which every browser honours for everything but framing. It
 * is what stands between a bug that lets someone else's text be treated as
 * markup (a callsign, an owner's name) and that text running as code:
 * scripts may only come from this site, plus the one inline script in
 * index.html, allowed by the hash of its exact contents.
 *
 * Network access stays broad on purpose (`https:` for fetches and images):
 * the relay is configurable at build time or from the console, and pinning
 * it here would silently break that. Plain http is allowed only for a local
 * server, and for any http address the build itself was pointed at.
 *
 * Builds only: the dev server injects inline scripts of its own.
 */
function contentSecurityPolicy(): Plugin {
  const httpOrigins = new Set<string>(['http://localhost:*', 'http://127.0.0.1:*']);
  for (const match of (process.env.VITE_PLANES_URL ?? '').matchAll(/http:\/\/[^/\s,{}]+/g)) httpOrigins.add(match[0]);
  return {
    name: 'liveplanes-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          (match) => `'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`,
        );
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${inline.join(' ')}`.trim(),
          // MapLibre falls back to a blob: worker when its worker is cross-origin.
          "worker-src 'self' blob:",
          "child-src 'self' blob:",
          `connect-src 'self' https: ${[...httpOrigins].join(' ')}`,
          // Map tiles, the aerial imagery, aircraft photos; data: for icons in CSS.
          "img-src 'self' data: blob: https:",
          "style-src 'self'",
          "font-src 'self' data:",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ');
        return html.replace(/(<meta charset="UTF-8" \/>)/, `$1\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

/** `npm run dev` runs the relay beside the dev server; `npm start` serves both from one. */
const relay = { target: process.env.RELAY_URL ?? 'http://localhost:8787', changeOrigin: true };

export default defineConfig({
  // Pages serves the app from /<repo>/, so the base path is set by the build.
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), contentSecurityPolicy()],
  server: {
    port: 5173,
    proxy: { '/planes': relay, '/find': relay, '/emergencies': relay, '/weather': relay },
  },
  build: {
    sourcemap: true,
    // Older than Vite's default, which leaves syntax in MapLibre that is an
    // error on phones a few years old and stops the whole app loading.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        // MapLibre is by far the largest dependency and changes rarely: in
        // its own chunk, browsers keep it across deploys of the app.
        codeSplitting: {
          groups: [
            { name: 'maplibre', test: /[\\/]node_modules[\\/]maplibre-gl[\\/][^?]*\.m?js$/ },
            { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/][^?]*\.js$/ },
          ],
        },
      },
    },
  },
  test: { environment: 'node' },
});
