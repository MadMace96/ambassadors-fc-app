import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { registerAiSynthesisRoutes } from './server/aiSynthesisRoute.ts';
import { registerAudioTranscribeRoutes } from './server/audioTranscribeRoute.ts';
import { registerBulkImportRoutes } from './server/bulkImportRoute.ts';
import { registerCalendarProxyRoutes } from './server/calendarProxyRoute.ts';
import { PUBLIC_DRILLS_DIR, registerDrillMediaUploadRoutes } from './server/drillMediaUploadRoute.ts';
import { registerDriveMediaRoutes } from './server/driveMediaRoute.ts';
import { registerMediaMetaRoutes } from './server/mediaMetaRoute.ts';
import { registerPushRoutes } from './server/pushRoutes.ts';
import { applySecurityHeaders, createRateLimiter } from './server/securityMiddleware.ts';
import { registerSheetProxyRoutes } from './server/sheetProxyRoute.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function readAppVersion(): string {
  try {
    const constPath = path.resolve(__dirname, 'src/shared/constants.ts');
    const raw = fs.readFileSync(constPath, 'utf8');
    const match = raw.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
    if (match && match[1]) return match[1].trim();
  } catch {
    // ignore fallback
  }
  return '4.9.8';
}

function readProductionBuildId(distDir: string): string {
  try {
    const swPath = path.join(distDir, 'sw.js');
    if (fs.existsSync(swPath)) {
      const raw = fs.readFileSync(swPath, 'utf8');
      const match = raw.match(/AFC_BUILD_ID\s*=\s*['"]([^'"]+)['"]/);
      if (match && match[1] && !match[1].includes('__AFC_BUILD_ID__')) {
        return match[1].trim();
      }
    }
  } catch {
    // ignore fallback
  }
  return '';
}

const APP_VERSION = readAppVersion();

async function startServer() {
  const app = express();
  applySecurityHeaders(app);
  const distDir = path.resolve(__dirname, 'dist');
  const buildId = isProduction ? readProductionBuildId(distDir) : `dev-${APP_VERSION}`;

  app.use('/api/synthesize-session', createRateLimiter({ windowMs: 60_000, max: 15, keyPrefix: 'ai' }));
  app.use('/api/transcribe-audio', createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'transcribe' }));
  app.use('/api/upload-drill-media', createRateLimiter({ windowMs: 60_000, max: 10, keyPrefix: 'upload' }));
  app.use('/api/push/', createRateLimiter({ windowMs: 60_000, max: 25, keyPrefix: 'push' }));
  app.use('/api/sheet-proxy', createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'sheet' }));
  app.use('/api/fetch-calendar', createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'cal' }));
  app.use('/api/bulk-import-links', createRateLimiter({ windowMs: 60_000, max: 20, keyPrefix: 'bulk' }));
  app.use('/api/drive-folder-files', createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'drive-list' }));
  app.use('/api/drive-media-proxy', createRateLimiter({ windowMs: 60_000, max: 180, keyPrefix: 'drive-media' }));
  app.use('/api/youtube-meta', createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'yt-meta' }));
  app.use('/api/media-meta', createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'media-meta' }));
  app.use('/api/local-drill-files', createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'local-drills' }));

  registerDrillMediaUploadRoutes(app);

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/app-version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ version: APP_VERSION, buildId: buildId || APP_VERSION, serverTime: Date.now() });
  });

  app.use('/drills', express.static(PUBLIC_DRILLS_DIR, { maxAge: '1d' }));

  registerAiSynthesisRoutes(app);
  registerAudioTranscribeRoutes(app);
  registerCalendarProxyRoutes(app);
  registerDriveMediaRoutes(app);
  registerMediaMetaRoutes(app);
  registerBulkImportRoutes(app);
  registerPushRoutes(app);
  registerSheetProxyRoutes(app);

  app.get('/firebase-applet-config.json', (req, res, next) => {
    if (!isProduction && ('import' in req.query || 'raw' in req.query || 'url' in req.query)) {
      next();
      return;
    }
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      res.setHeader('Cache-Control', 'no-store');
      res.type('application/json').sendFile(cfgPath);
    } else {
      res.status(404).json({ error: 'Workspace config not provisioned.' });
    }
  });

  if (!isProduction) {
    app.use((req, res, next) => {
      if (req.path === '/' || req.path === '/index.html') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      } else if (req.path === '/sw.js') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      } else if (req.path === '/manifest.webmanifest') {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
      next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.endsWith('/sw.js')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (normalized.endsWith('/index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (normalized.endsWith('/manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (/\/assets\/.+-[a-zA-Z0-9_-]{6,}\.[a-z0-9]+$/i.test(normalized)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
          }
        }
      }));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ambassadors FC server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
