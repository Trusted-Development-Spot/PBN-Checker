import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

import type {Plugin} from 'vite';

const isAiStudioPreview =
  Boolean(process.env.K_SERVICE) ||
  (typeof process.env.APP_URL === 'string' && process.env.APP_URL.includes('.run.app'));

function revbidPreviewGuard(): Plugin {
  const revbidTag = '<script type="text/javascript" src="//prebid.revbid.net/20373/revbid.js" async></script>';
  const guardedLoader =
    '<script>(function(){if(/(^|\\.)pbnskye\\.com$/i.test(location.hostname)){var s=document.createElement("script");s.type="text/javascript";s.src="//prebid.revbid.net/20373/revbid.js";s.async=true;document.head.appendChild(s);}})();</script>';
  return {
    name: 'revbid-preview-guard',
    transformIndexHtml(html) {
      if (!isAiStudioPreview) return html;
      return html.replace(revbidTag, guardedLoader);
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), revbidPreviewGuard()],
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
          guides: path.resolve(__dirname, 'guides.html'),
          about: path.resolve(__dirname, 'about.html'),
          contact: path.resolve(__dirname, 'contact.html'),
          privacy: path.resolve(__dirname, 'privacy-policy.html'),
          cookie: path.resolve(__dirname, 'cookie-policy.html'),
          disclaimer: path.resolve(__dirname, 'disclaimer.html'),
          terms: path.resolve(__dirname, 'terms.html'),
        },
      },
    },
  };
});
