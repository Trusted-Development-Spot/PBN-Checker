import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

import fs from 'fs';
import type {Plugin} from 'vite';

const CLEAN_ROUTES: Record<string, string> = {
  '/expired-domain-checker': '/expired-domain-checker.html',
  '/seo-guides': '/seo-guides.html',
  '/about-us': '/about-us.html',
  '/contact-us': '/contact-us.html',
  '/privacy-policy': '/privacy-policy.html',
  '/cookie-policy': '/cookie-policy.html',
  '/disclaimer': '/disclaimer.html',
  '/terms': '/terms.html',
};

function cleanUrlsPlugin(): Plugin {
  const applyRewrite = (middlewares: any) => {
    middlewares.use((req: any, _res: any, next: any) => {
      if (req.url) {
        const [pathname, query] = req.url.split('?');
        const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
        const target = CLEAN_ROUTES[normalized];
        if (target && fs.existsSync(path.resolve(__dirname, target.slice(1)))) {
          req.url = query ? `${target}?${query}` : target;
        }
      }
      next();
    });
  };

  return {
    name: 'clean-urls-middleware',
    configureServer(server) {
      applyRewrite(server.middlewares);
    },
    configurePreviewServer(server) {
      applyRewrite(server.middlewares);
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [cleanUrlsPlugin(), react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          expiredChecker: path.resolve(__dirname, 'expired-domain-checker.html'),
          seoGuides: path.resolve(__dirname, 'seo-guides.html'),
          aboutUs: path.resolve(__dirname, 'about-us.html'),
          contactUs: path.resolve(__dirname, 'contact-us.html'),
          privacy: path.resolve(__dirname, 'privacy-policy.html'),
          cookie: path.resolve(__dirname, 'cookie-policy.html'),
          disclaimer: path.resolve(__dirname, 'disclaimer.html'),
          terms: path.resolve(__dirname, 'terms.html'),
        },
      },
    },
  };
});
