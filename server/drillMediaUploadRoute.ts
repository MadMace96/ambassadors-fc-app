import AdmZip from 'adm-zip';
import express, { type Express } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireFirebaseAuth, requireNonAnonymousAuth } from './firebaseAuthGuard.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PUBLIC_DRILLS_DIR = path.resolve(__dirname, '..', 'public', 'drills');
const ALLOWED_IMAGE_EXT_RE = /\.(gif|png|jpg|jpeg|webp)$/i;
const ZIP_EXT_RE = /\.zip$/i;
const MAX_EXTRACT_FILES = 500;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_EXTRACT_BYTES = 150 * 1024 * 1024;

export interface LocalDrillMediaFile {
  name: string;
  relativePath: string;
  relativeUrl: string;
  subFolder?: string;
  sizeBytes: number;
}

export function ensurePublicDrillsDir(): string {
  fs.mkdirSync(PUBLIC_DRILLS_DIR, { recursive: true });
  return PUBLIC_DRILLS_DIR;
}

function isIgnoredArchivePath(entryPath: string): boolean {
  const norm = String(entryPath || '').replace(/\\/g, '/').trim();
  if (!norm) return true;
  if (norm.startsWith('__MACOSX/') || norm.includes('/__MACOSX/')) return true;
  const base = norm.split('/').pop() || '';
  if (!base || base.startsWith('.') || base.startsWith('._')) return true;
  return false;
}

function sanitizeLeafFilename(rawName: string): string {
  const clean = path.basename(String(rawName || '').trim())
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || clean === '.' || clean === '..') return '';
  return ALLOWED_IMAGE_EXT_RE.test(clean) ? clean : '';
}

function inferSubFolderFromRelativePath(rawRelPath: string, fallbackSubFolder = ''): string {
  const parts = String(rawRelPath || '')
    .replace(/\\/g, '/')
    .split('/')
    .map(p => p.trim())
    .filter(p => p && p !== '.' && p !== '..');
  if (parts.length >= 2) {
    for (let i = parts.length - 2; i >= 0; i--) {
      const seg = parts[i];
      if (!/^(drills|gifs|animations|media|assets|public)$/i.test(seg)) {
        return seg.slice(0, 64);
      }
    }
  }
  return String(fallbackSubFolder || '').trim().slice(0, 64);
}

function writeSafeDrillImageFile(
  rawName: string,
  buffer: Buffer,
  relativePath = '',
  subFolderHint = ''
): LocalDrillMediaFile | null {
  const safeName = sanitizeLeafFilename(rawName);
  if (!safeName || !Buffer.isBuffer(buffer) || buffer.length < 24 || buffer.length > MAX_FILE_BYTES) {
    return null;
  }
  const dir = ensurePublicDrillsDir();
  const destPath = path.resolve(dir, safeName);
  const relToRoot = path.relative(dir, destPath);
  if (!relToRoot || relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) {
    return null;
  }
  fs.writeFileSync(destPath, buffer);
  const subFolder = inferSubFolderFromRelativePath(relativePath, subFolderHint);
  return {
    name: safeName,
    relativePath: 'drills/' + safeName,
    relativeUrl: '/drills/' + encodeURIComponent(safeName),
    ...(subFolder ? { subFolder } : {}),
    sizeBytes: buffer.length
  };
}

export function extractArchiveBufferToPublicDrills(
  zipBuffer: Buffer,
  subFolderHint = ''
): { extracted: LocalDrillMediaFile[]; skippedCount: number } {
  const extracted: LocalDrillMediaFile[] = [];
  let skippedCount = 0;
  let totalBytes = 0;

  const zip = new AdmZip(zipBuffer);
  const entries = zip.getEntries();

  for (const entry of entries) {
    if (entry.isDirectory) continue;
    if (extracted.length >= MAX_EXTRACT_FILES) break;
    const entryName = String(entry.entryName || '').replace(/\\/g, '/');
    if (isIgnoredArchivePath(entryName)) continue;
    const leaf = path.basename(entryName);
    if (!ALLOWED_IMAGE_EXT_RE.test(leaf)) {
      skippedCount++;
      continue;
    }
    const rawSize = Number(entry.header?.size || 0);
    if (rawSize > MAX_FILE_BYTES || totalBytes + rawSize > MAX_TOTAL_EXTRACT_BYTES) {
      skippedCount++;
      continue;
    }
    const data = entry.getData();
    if (!data || data.length > MAX_FILE_BYTES || totalBytes + data.length > MAX_TOTAL_EXTRACT_BYTES) {
      skippedCount++;
      continue;
    }
    totalBytes += data.length;
    const saved = writeSafeDrillImageFile(leaf, data, entryName, subFolderHint);
    if (saved) {
      extracted.push(saved);
    } else {
      skippedCount++;
    }
  }

  return { extracted, skippedCount };
}

export function saveUploadedBufferToPublicDrills(
  rawFilename: string,
  buffer: Buffer,
  relativePath = '',
  subFolderHint = ''
): { saved: LocalDrillMediaFile[]; skippedCount: number } {
  const cleanName = path.basename(String(rawFilename || '').trim());
  if (ZIP_EXT_RE.test(cleanName)) {
    return (() => {
      const res = extractArchiveBufferToPublicDrills(buffer, subFolderHint);
      return { saved: res.extracted, skippedCount: res.skippedCount };
    })();
  }
  const single = writeSafeDrillImageFile(cleanName, buffer, relativePath, subFolderHint);
  return single ? { saved: [single], skippedCount: 0 } : { saved: [], skippedCount: 1 };
}

const processedLocalZipSignatures = new Map<string, string>();

function autoExtractLocalZipArchives(curDir: string, prefixRel: string, depth: number): void {
  if (depth > 2) return;
  let items: fs.Dirent[] = [];
  try {
    items = fs.readdirSync(curDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const item of items) {
    if (item.name.startsWith('.') || item.name === '__MACOSX') continue;
    const absPath = path.join(curDir, item.name);
    const nextRel = prefixRel ? prefixRel + '/' + item.name : item.name;
    if (item.isDirectory()) {
      autoExtractLocalZipArchives(absPath, nextRel, depth + 1);
    } else if (item.isFile() && ZIP_EXT_RE.test(item.name)) {
      try {
        const st = fs.statSync(absPath);
        if (st.size <= 0 || st.size > MAX_TOTAL_EXTRACT_BYTES) continue;
        const sig = `${st.mtimeMs}:${st.size}`;
        if (processedLocalZipSignatures.get(absPath) === sig) continue;
        const buf = fs.readFileSync(absPath);
        extractArchiveBufferToPublicDrills(buf, prefixRel);
        processedLocalZipSignatures.set(absPath, sig);
      } catch {
        // ignore unreadable/corrupt archive
      }
    }
  }
}

export function listLocalDrillMediaFiles(): LocalDrillMediaFile[] {
  const dir = ensurePublicDrillsDir();
  autoExtractLocalZipArchives(dir, '', 0);
  const out: LocalDrillMediaFile[] = [];
  const seen = new Set<string>();

  const walk = (curDir: string, prefixRel: string, depth: number) => {
    if (depth > 2) return;
    let items: fs.Dirent[] = [];
    try {
      items = fs.readdirSync(curDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (item.name.startsWith('.') || item.name === '__MACOSX') continue;
      const absPath = path.join(curDir, item.name);
      const nextRel = prefixRel ? prefixRel + '/' + item.name : item.name;
      if (item.isDirectory()) {
        walk(absPath, nextRel, depth + 1);
      } else if (item.isFile() && ALLOWED_IMAGE_EXT_RE.test(item.name)) {
        const key = nextRel.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        let sizeBytes = 0;
        try {
          sizeBytes = fs.statSync(absPath).size;
        } catch {
          // ignore
        }
        const subFolder = prefixRel ? prefixRel.split('/')[0] : '';
        const encodedUrl =
          '/drills/' +
          nextRel
            .split('/')
            .map(seg => encodeURIComponent(seg))
            .join('/');
        out.push({
          name: item.name,
          relativePath: 'drills/' + nextRel,
          relativeUrl: encodedUrl,
          ...(subFolder ? { subFolder } : {}),
          sizeBytes
        });
      }
    }
  };

  walk(dir, '', 0);
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export function registerDrillMediaUploadRoutes(app: Express): void {
  ensurePublicDrillsDir();

  app.get('/api/local-drill-files', requireFirebaseAuth, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const files = listLocalDrillMediaFiles();
      res.json({ ok: true, files });
    } catch {
      res.status(500).json({ ok: false, files: [], error: 'Failed to scan local drill files.' });
    }
  });

  app.post('/api/upload-drill-media', requireNonAnonymousAuth, express.json({ limit: '85mb' }), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const rawFiles = Array.isArray(req.body?.files) ? req.body.files : [];
      if (rawFiles.length === 0) {
        res.status(400).json({ ok: false, saved: [], error: 'No files provided.' });
        return;
      }

      const savedAll: LocalDrillMediaFile[] = [];
      let skippedCount = 0;

      for (const item of rawFiles.slice(0, 300)) {
        if (!item || typeof item !== 'object') continue;
        const name = String(item.name || '').trim();
        const relativePath = String(item.relativePath || name).trim();
        const rawB64 = String(item.base64 || '').trim();
        if (!name || !rawB64) {
          skippedCount++;
          continue;
        }
        const cleanedB64 = rawB64.replace(/^data:[^;]+;base64,/i, '');
        const buf = Buffer.from(cleanedB64, 'base64');
        if (!buf || buf.length === 0) {
          skippedCount++;
          continue;
        }
        const resSave = saveUploadedBufferToPublicDrills(name, buf, relativePath);
        savedAll.push(...resSave.saved);
        skippedCount += resSave.skippedCount;
      }

      const allLocal = listLocalDrillMediaFiles();
      res.json({
        ok: savedAll.length > 0,
        saved: savedAll,
        skippedCount,
        totalLocalCount: allLocal.length,
        localFiles: allLocal,
        ...(savedAll.length === 0
          ? { error: 'No valid GIF/image files (.gif, .png, .jpg, .webp) were found in the upload.' }
          : {})
      });
    } catch {
      res.status(500).json({ ok: false, saved: [], error: 'Failed to process uploaded drill files.' });
    }
  });
}
