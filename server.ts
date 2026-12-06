import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { registerAiSynthesisRoutes } from './server/aiSynthesisRoute.ts';
import { registerBulkImportRoutes } from './server/bulkImportRoute.ts';
import { registerCalendarProxyRoutes } from './server/calendarProxyRoute.ts';
import { registerMediaMetaRoutes } from './server/mediaMetaRoute.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const APP_VERSION = '4.0.0';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/app-version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ version: APP_VERSION, serverTime: Date.now() });
  });

  registerAiSynthesisRoutes(app);
  registerCalendarProxyRoutes(app);
  registerMediaMetaRoutes(app);
  registerBulkImportRoutes(app);

  app.get('/firebase-applet-config.json', (_req, res) => {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      res.type('application/json').sendFile(cfgPath);
    } else {
      res.status(404).json({ error: 'Workspace config not provisioned.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ambassadors FC server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
