import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function readAppVersionFromConstants(rootDir: string): string {
  try {
    const constPath = path.resolve(rootDir, 'src/shared/constants.ts');
    const raw = fs.readFileSync(constPath, 'utf8');
    const match = raw.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
    if (match && match[1]) return match[1].trim();
  } catch {
    // ignore fallback
  }
  return '4.7.1';
}

function afcPwaVersionedSwPlugin(): Plugin {
  const devBootStamp = Date.now().toString(36);
  return {
    name: 'afc-pwa-versioned-sw',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqUrl = (req.url || '').split('?')[0];
        if (reqUrl !== '/sw.js') return next();
        try {
          const swSrcPath = path.resolve(__dirname, 'public/sw.js');
          const rawSw = fs.readFileSync(swSrcPath, 'utf8');
          const appVer = readAppVersionFromConstants(__dirname);
          const buildId = `dev-v${appVer}-${devBootStamp}`;
          const renderedSw = rawSw
            .replace(/__AFC_BUILD_ID__/g, buildId)
            .replace(/\/\*__AFC_PRECACHE_ASSETS__\*\/\s*\[\]/g, '[]');
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.end(renderedSw);
        } catch {
          next();
        }
      });
    },
    writeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const swDistPath = path.resolve(distDir, 'sw.js');
      if (!fs.existsSync(swDistPath)) return;

      const assetsDir = path.resolve(distDir, 'assets');
      const assetFiles: string[] = [];
      const hash = crypto.createHash('sha256');

      const indexPath = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        hash.update(fs.readFileSync(indexPath));
      }

      if (fs.existsSync(assetsDir)) {
        const entries = fs.readdirSync(assetsDir).sort();
        for (const name of entries) {
          const fullPath = path.resolve(assetsDir, name);
          if (!fs.statSync(fullPath).isFile()) continue;
          hash.update(name);
          if (/\.(?:js|mjs|css|woff2?|svg|png)$/i.test(name)) {
            assetFiles.push(`/assets/${name}`);
          }
        }
      }

      const appVer = readAppVersionFromConstants(__dirname);
      const shortHash = hash.digest('hex').slice(0, 8);
      const buildId = `v${appVer}-${shortHash}`;

      const rawSw = fs.readFileSync(swDistPath, 'utf8');
      const stampedSw = rawSw
        .replace(/__AFC_BUILD_ID__/g, buildId)
        .replace(/\/\*__AFC_PRECACHE_ASSETS__\*\/\s*\[\]/g, JSON.stringify(assetFiles));

      fs.writeFileSync(swDistPath, stampedSw, 'utf8');
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      afcPwaVersionedSwPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
