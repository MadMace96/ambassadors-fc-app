import type { Express } from 'express';
import { requireFirebaseHeaderToken } from './firebaseAuthGuard.ts';
import { extractArchiveBufferToPublicDrills, listLocalDrillMediaFiles, saveUploadedBufferToPublicDrills, type LocalDrillMediaFile } from './drillMediaUploadRoute.ts';

export interface DriveFolderMediaFile {
  id: string;
  name: string;
  mimeType: string;
  folderId: string;
  subFolder?: string;
  localUrl?: string;
}

const VALID_DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,120}$/;
const ALLOWED_DRIVE_HOSTS = new Set(['drive.google.com', 'docs.google.com']);
const MEDIA_FILENAME_RE = /\.(?:gif|png|jpg|jpeg|webp)$/i;
const ZIP_FILENAME_RE = /\.zip$/i;

export function extractDriveFolderIdFromInput(rawInput: string): string {
  const clean = String(rawInput || '').trim();
  if (!clean) return '';
  if (VALID_DRIVE_ID_RE.test(clean) && !clean.includes('/') && !clean.includes('.')) {
    return clean;
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return '';
  }
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !ALLOWED_DRIVE_HOSTS.has(parsed.hostname.toLowerCase())) {
    return '';
  }
  const folderMatch = parsed.pathname.match(/\/folders\/([A-Za-z0-9_-]{10,120})/i);
  if (folderMatch && VALID_DRIVE_ID_RE.test(folderMatch[1])) {
    return folderMatch[1];
  }
  const idParam = parsed.searchParams.get('id') || '';
  if (VALID_DRIVE_ID_RE.test(idParam)) {
    return idParam;
  }
  return '';
}

function extractBearerToken(authHeader: unknown): string {
  const raw = String(authHeader || '').trim();
  const match = raw.match(/^Bearer\s+([^\s]+)$/i);
  return match && match[1] ? match[1].trim() : '';
}

function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec) || 32))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16) || 32));
}

function decodeJsEscapedString(input: string): string {
  return String(input || '')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

async function fetchDriveFolderPage(targetUrl: string): Promise<{
  status: number;
  finalUrl: string;
  redirectedToLogin: boolean;
  body: string;
}> {
  let currentUrl = new URL(targetUrl);
  for (let hop = 0; hop < 4; hop++) {
    if (!ALLOWED_DRIVE_HOSTS.has(currentUrl.hostname.toLowerCase())) {
      const loginRedirect = currentUrl.hostname.toLowerCase() === 'accounts.google.com';
      return { status: 401, finalUrl: currentUrl.toString(), redirectedToLogin: loginRedirect, body: '' };
    }
    const resp = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) break;
      const nextUrl = new URL(loc, currentUrl);
      if (nextUrl.hostname.toLowerCase() === 'accounts.google.com') {
        return { status: resp.status, finalUrl: nextUrl.toString(), redirectedToLogin: true, body: '' };
      }
      if (!ALLOWED_DRIVE_HOSTS.has(nextUrl.hostname.toLowerCase())) {
        return { status: resp.status, finalUrl: nextUrl.toString(), redirectedToLogin: false, body: '' };
      }
      currentUrl = nextUrl;
      continue;
    }
    const text = await resp.text();
    const isLoginBody = /ServiceLogin|accounts\.google\.com\/v3\/signin/i.test(text.slice(0, 6000));
    return {
      status: resp.status,
      finalUrl: currentUrl.toString(),
      redirectedToLogin: isLoginBody || resp.status === 401 || resp.status === 403,
      body: text
    };
  }
  return { status: 502, finalUrl: targetUrl, redirectedToLogin: false, body: '' };
}

function parseEmbeddedFolderViewHtml(
  html: string,
  folderId: string,
  subFolderName = ''
): { files: DriveFolderMediaFile[]; subFolders: Array<{ id: string; name: string }>; zipFiles: DriveFolderMediaFile[] } {
  const files: DriveFolderMediaFile[] = [];
  const zipFiles: DriveFolderMediaFile[] = [];
  const subFolders: Array<{ id: string; name: string }> = [];
  const seenIds = new Set<string>();

  const entryBlocks = html.split(/class="flip-entry"[^>]*id="entry-([A-Za-z0-9_-]{10,120})"/i);
  for (let i = 1; i + 1 < entryBlocks.length; i += 2) {
    const entryId = entryBlocks[i];
    const chunk = entryBlocks[i + 1].slice(0, 2000);
    if (!VALID_DRIVE_ID_RE.test(entryId) || seenIds.has(entryId)) continue;
    const titleMatch = chunk.match(/class="flip-entry-title"[^>]*>([^<]+)<\/div>/i);
    const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : '';
    if (!title) continue;
    const isFolder = /\/folders\/|folder\.svg|icon_11_folder/i.test(chunk);
    if (isFolder) {
      seenIds.add(entryId);
      subFolders.push({ id: entryId, name: title });
      continue;
    }
    if (ZIP_FILENAME_RE.test(title)) {
      seenIds.add(entryId);
      zipFiles.push({
        id: entryId,
        name: title,
        mimeType: 'application/zip',
        folderId,
        ...(subFolderName ? { subFolder: subFolderName } : {})
      });
      continue;
    }
    if (MEDIA_FILENAME_RE.test(title) || /gif|image/i.test(chunk)) {
      seenIds.add(entryId);
      const extMatch = title.match(/\.([a-z0-9]+)$/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : 'gif';
      files.push({
        id: entryId,
        name: title,
        mimeType: ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/gif',
        folderId,
        ...(subFolderName ? { subFolder: subFolderName } : {})
      });
    }
  }
  return { files, subFolders, zipFiles };
}

function parseDriveFolderWebHtml(html: string, folderId: string, subFolderName = ''): DriveFolderMediaFile[] {
  const files: DriveFolderMediaFile[] = [];
  const seenIds = new Set<string>();
  const normalized = decodeJsEscapedString(html);

  const tupleRe = /\["([A-Za-z0-9_-]{18,80})"(?:,null|\s*,\s*\["[^"]*"\])[^[\]]{0,240}"([^"\\]{2,180}\.(?:gif|png|jpg|jpeg|webp))"/gi;
  for (const m of normalized.matchAll(tupleRe)) {
    const id = m[1];
    const name = decodeHtmlEntities(m[2]).trim();
    if (!VALID_DRIVE_ID_RE.test(id) || id === folderId || seenIds.has(id) || !MEDIA_FILENAME_RE.test(name)) continue;
    seenIds.add(id);
    const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || 'gif').toLowerCase();
    files.push({
      id,
      name,
      mimeType: ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/gif',
      folderId,
      ...(subFolderName ? { subFolder: subFolderName } : {})
    });
  }

  const dataIdRe = /data-id="([A-Za-z0-9_-]{18,80})"[\s\S]{0,600}?(?:aria-label|data-tooltip)="([^"]+\.(?:gif|png|jpg|jpeg|webp))"/gi;
  for (const m of normalized.matchAll(dataIdRe)) {
    const id = m[1];
    const name = decodeHtmlEntities(m[2]).trim();
    if (!VALID_DRIVE_ID_RE.test(id) || id === folderId || seenIds.has(id) || !MEDIA_FILENAME_RE.test(name)) continue;
    seenIds.add(id);
    files.push({
      id,
      name,
      mimeType: /\.gif$/i.test(name) ? 'image/gif' : 'image/png',
      folderId,
      ...(subFolderName ? { subFolder: subFolderName } : {})
    });
  }

  return files;
}

async function downloadDriveFileBuffer(
  fileId: string,
  auth: { oauthToken?: string; apiKey?: string }
): Promise<Buffer | null> {
  if (!VALID_DRIVE_ID_RE.test(fileId)) return null;
  const headers: Record<string, string> = {};
  let url = '';
  if (auth.oauthToken) {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
    headers.Authorization = `Bearer ${auth.oauthToken}`;
  } else if (auth.apiKey) {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(auth.apiKey)}`;
  } else {
    url = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
  }
  try {
    const resp = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
      headers
    });
    if (!resp.ok) return null;
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    return buf.length > 0 ? buf : null;
  } catch {
    return null;
  }
}

async function listFolderViaDriveApi(
  folderId: string,
  auth: { oauthToken?: string; apiKey?: string }
): Promise<{
  ok: boolean;
  accessState: 'ok' | 'private' | 'unreachable';
  files: DriveFolderMediaFile[];
  zipFiles: DriveFolderMediaFile[];
  error?: string;
}> {
  const allFiles: DriveFolderMediaFile[] = [];
  const zipFiles: DriveFolderMediaFile[] = [];
  const seenIds = new Set<string>();
  const queue: Array<{ id: string; subFolder: string; depth: number }> = [{ id: folderId, subFolder: '', depth: 0 }];
  const visitedFolders = new Set<string>();

  while (queue.length > 0 && visitedFolders.size < 20) {
    const cur = queue.shift()!;
    if (!VALID_DRIVE_ID_RE.test(cur.id) || visitedFolders.has(cur.id)) continue;
    visitedFolders.add(cur.id);

    let pageToken = '';
    for (let page = 0; page < 5; page++) {
      const qs = new URLSearchParams({
        q: `'${cur.id}' in parents and trashed = false`,
        pageSize: '200',
        fields: 'nextPageToken,files(id,name,mimeType)',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true'
      });
      if (!auth.oauthToken && auth.apiKey) {
        qs.set('key', auth.apiKey);
      }
      if (pageToken) qs.set('pageToken', pageToken);

      const headers: Record<string, string> = { Accept: 'application/json' };
      if (auth.oauthToken) {
        headers.Authorization = `Bearer ${auth.oauthToken}`;
      }

      const upstream = await fetch(`https://www.googleapis.com/drive/v3/files?${qs.toString()}`, {
        method: 'GET',
        signal: AbortSignal.timeout(10000),
        headers
      });

      if (upstream.status === 401 || upstream.status === 403) {
        return {
          ok: false,
          accessState: 'private',
          files: [],
          zipFiles: [],
          error: auth.oauthToken
            ? 'Your connected Google account does not have permission to read that Drive folder.'
            : 'Google Drive folder is private. Click "Connect Google Drive" or share the folder with "Anyone with the link".'
        };
      }
      if (!upstream.ok) {
        return {
          ok: false,
          accessState: 'unreachable',
          files: [],
          zipFiles: [],
          error: `Google Drive API returned status ${upstream.status}.`
        };
      }
      const data = (await upstream.json()) as {
        nextPageToken?: string;
        files?: Array<{ id?: string; name?: string; mimeType?: string }>;
      };
      const items = Array.isArray(data.files) ? data.files : [];
      for (const item of items) {
        const fid = String(item.id || '').trim();
        const name = String(item.name || '').trim();
        const mime = String(item.mimeType || '').trim();
        if (!VALID_DRIVE_ID_RE.test(fid) || !name) continue;
        if (mime === 'application/vnd.google-apps.folder' && cur.depth < 2) {
          queue.push({ id: fid, subFolder: cur.subFolder ? `${cur.subFolder}/${name}` : name, depth: cur.depth + 1 });
          continue;
        }
        if ((ZIP_FILENAME_RE.test(name) || mime === 'application/zip' || mime === 'application/x-zip-compressed') && !seenIds.has(fid)) {
          seenIds.add(fid);
          zipFiles.push({
            id: fid,
            name,
            mimeType: mime || 'application/zip',
            folderId: cur.id,
            ...(cur.subFolder ? { subFolder: cur.subFolder } : {})
          });
          continue;
        }
        if ((MEDIA_FILENAME_RE.test(name) || /^image\//i.test(mime)) && !seenIds.has(fid)) {
          seenIds.add(fid);
          allFiles.push({
            id: fid,
            name,
            mimeType: mime || 'image/gif',
            folderId: cur.id,
            ...(cur.subFolder ? { subFolder: cur.subFolder } : {})
          });
        }
      }
      pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : '';
      if (!pageToken) break;
    }
  }

  return { ok: true, accessState: 'ok', files: allFiles, zipFiles };
}

async function listFolderViaPublicHtml(folderId: string): Promise<{
  ok: boolean;
  accessState: 'ok' | 'private' | 'unreachable';
  files: DriveFolderMediaFile[];
  zipFiles: DriveFolderMediaFile[];
  error?: string;
}> {
  const allFiles: DriveFolderMediaFile[] = [];
  const zipFiles: DriveFolderMediaFile[] = [];
  const seenIds = new Set<string>();
  const folderQueue: Array<{ id: string; subFolder: string; depth: number }> = [{ id: folderId, subFolder: '', depth: 0 }];
  const visitedFolders = new Set<string>();
  let sawPrivate = false;
  let sawReachablePage = false;

  while (folderQueue.length > 0 && visitedFolders.size < 20) {
    const cur = folderQueue.shift()!;
    if (!VALID_DRIVE_ID_RE.test(cur.id) || visitedFolders.has(cur.id)) continue;
    visitedFolders.add(cur.id);

    const embRes = await fetchDriveFolderPage(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(cur.id)}#list`);
    if (embRes.redirectedToLogin) {
      sawPrivate = true;
    } else if (embRes.status >= 200 && embRes.status < 300 && embRes.body) {
      sawReachablePage = true;
      const parsed = parseEmbeddedFolderViewHtml(embRes.body, cur.id, cur.subFolder);
      for (const f of parsed.files) {
        if (!seenIds.has(f.id)) {
          seenIds.add(f.id);
          allFiles.push(f);
        }
      }
      for (const zf of parsed.zipFiles) {
        if (!seenIds.has(zf.id)) {
          seenIds.add(zf.id);
          zipFiles.push(zf);
        }
      }
      if (cur.depth < 2) {
        for (const sf of parsed.subFolders) {
          const nextSub = cur.subFolder ? `${cur.subFolder}/${sf.name}` : sf.name;
          folderQueue.push({ id: sf.id, subFolder: nextSub, depth: cur.depth + 1 });
        }
      }
    }

    if (allFiles.length === 0) {
      const folderRes = await fetchDriveFolderPage(`https://drive.google.com/drive/folders/${encodeURIComponent(cur.id)}`);
      if (folderRes.redirectedToLogin) {
        sawPrivate = true;
      } else if (folderRes.status >= 200 && folderRes.status < 300 && folderRes.body) {
        sawReachablePage = true;
        const parsedWeb = parseDriveFolderWebHtml(folderRes.body, cur.id, cur.subFolder);
        for (const f of parsedWeb) {
          if (!seenIds.has(f.id)) {
            seenIds.add(f.id);
            allFiles.push(f);
          }
        }
      }
    }
  }

  if (!sawReachablePage && sawPrivate) {
    return {
      ok: false,
      accessState: 'private',
      files: [],
      zipFiles: [],
      error: 'Google Drive folder is private. Click "Connect Google Drive" below or share the folder with "Anyone with the link" (Viewer).'
    };
  }
  if (!sawReachablePage) {
    return {
      ok: false,
      accessState: 'unreachable',
      files: [],
      zipFiles: [],
      error: 'Unable to reach the configured Google Drive folder.'
    };
  }
  return { ok: true, accessState: 'ok', files: allFiles, zipFiles };
}

async function cacheDriveMediaToLocalDrills(
  files: DriveFolderMediaFile[],
  zipFiles: DriveFolderMediaFile[],
  auth: { oauthToken?: string; apiKey?: string }
): Promise<LocalDrillMediaFile[]> {
  for (const zf of zipFiles.slice(0, 4)) {
    try {
      const buf = await downloadDriveFileBuffer(zf.id, auth);
      if (buf) {
        extractArchiveBufferToPublicDrills(buf, zf.subFolder || '');
      }
    } catch {
      // ignore archive failure
    }
  }

  const afterZipLocal = listLocalDrillMediaFiles();
  const existingNames = new Set(afterZipLocal.map(f => f.name.toLowerCase()));
  const missingImages = files.filter(f => f && f.name && !existingNames.has(f.name.toLowerCase())).slice(0, 120);
  if (missingImages.length > 0) {
    const concurrency = 4;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, missingImages.length) }, async () => {
      while (cursor < missingImages.length) {
        const idx = cursor++;
        const item = missingImages[idx];
        const buf = await downloadDriveFileBuffer(item.id, auth);
        if (buf) {
          saveUploadedBufferToPublicDrills(item.name, buf, item.subFolder ? `${item.subFolder}/${item.name}` : item.name, item.subFolder || '');
        }
      }
    });
    await Promise.allSettled(workers);
  }

  const updatedLocal = listLocalDrillMediaFiles();
  const localByName = new Map(updatedLocal.map(f => [f.name.toLowerCase(), f.relativeUrl]));
  files.forEach(f => {
    const hit = localByName.get(f.name.toLowerCase());
    if (hit) f.localUrl = hit;
  });
  return updatedLocal;
}

export function registerDriveMediaRoutes(app: Express): void {
  app.get('/api/drive-folder-files', requireFirebaseHeaderToken, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const rawFolderUrl = typeof req.query.folderUrl === 'string' ? req.query.folderUrl.trim() : '';
    const rawFolderId = typeof req.query.folderId === 'string' ? req.query.folderId.trim() : '';
    const folderId = extractDriveFolderIdFromInput(rawFolderId || rawFolderUrl);
    const oauthToken = extractBearerToken(req.headers.authorization);

    if (!folderId) {
      res.status(400).json({
        ok: false,
        accessState: 'invalid',
        folderId: '',
        files: [],
        error: 'Provide a valid Google Drive folder URL or folder ID.'
      });
      return;
    }

    try {
      const driveApiKey = String(process.env.GOOGLE_DRIVE_API_KEY || '').trim();
      if (oauthToken) {
        const oauthResult = await listFolderViaDriveApi(folderId, { oauthToken });
        const localFiles = oauthResult.ok
          ? await cacheDriveMediaToLocalDrills(oauthResult.files, oauthResult.zipFiles, { oauthToken })
          : listLocalDrillMediaFiles();
        res.json({
          ok: oauthResult.ok,
          accessState: oauthResult.accessState,
          folderId,
          source: 'drive-oauth',
          files: oauthResult.files,
          localFiles,
          ...(oauthResult.error ? { error: oauthResult.error } : {})
        });
        return;
      }

      if (driveApiKey) {
        const apiResult = await listFolderViaDriveApi(folderId, { apiKey: driveApiKey });
        if (apiResult.ok || apiResult.accessState === 'private') {
          const localFiles = apiResult.ok
            ? await cacheDriveMediaToLocalDrills(apiResult.files, apiResult.zipFiles, { apiKey: driveApiKey })
            : listLocalDrillMediaFiles();
          res.json({
            ok: apiResult.ok,
            accessState: apiResult.accessState,
            folderId,
            source: 'drive-api',
            files: apiResult.files,
            localFiles,
            ...(apiResult.error ? { error: apiResult.error } : {})
          });
          return;
        }
      }

      const publicResult = await listFolderViaPublicHtml(folderId);
      const localFiles = publicResult.ok && (publicResult.zipFiles.length > 0 || publicResult.files.length > 0)
        ? await cacheDriveMediaToLocalDrills(publicResult.files, publicResult.zipFiles, {})
        : listLocalDrillMediaFiles();
      res.json({
        ok: publicResult.ok,
        accessState: publicResult.accessState,
        folderId,
        source: 'drive-public',
        files: publicResult.files,
        localFiles,
        ...(publicResult.error ? { error: publicResult.error } : {})
      });
    } catch {
      res.json({
        ok: false,
        accessState: 'unreachable',
        folderId,
        files: [],
        localFiles: listLocalDrillMediaFiles(),
        error: 'Could not connect to Google Drive right now.'
      });
    }
  });

function detectImageMimeFromMagicBytes(buf: Buffer): string | null {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

function isLikelyHtmlPayload(buf: Buffer): boolean {
  const head = buf.subarray(0, 96).toString('utf8').trimStart().toLowerCase();
  return head.startsWith('<!doc') || head.startsWith('<html') || head.startsWith('<head') || head.startsWith('<script');
}

  app.get('/api/drive-media-proxy', async (req, res) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!VALID_DRIVE_ID_RE.test(rawId)) {
      res.status(400).send('Invalid Drive file id');
      return;
    }

    const oauthToken = extractBearerToken(req.headers.authorization);
    if (oauthToken) {
      try {
        const authRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(rawId)}?alt=media&supportsAllDrives=true`,
          {
            method: 'GET',
            signal: AbortSignal.timeout(15000),
            headers: {
              Authorization: `Bearer ${oauthToken}`,
              Accept: 'image/gif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8'
            }
          }
        );
        if (authRes.ok) {
          const ct = String(authRes.headers.get('content-type') || '').toLowerCase();
          if (ct.startsWith('image/') || ct === 'application/octet-stream' || !ct) {
            const contentLength = Number(authRes.headers.get('content-length') || 0);
            const buf = contentLength <= 12 * 1024 * 1024 ? Buffer.from(await authRes.arrayBuffer()) : null;
            if (buf && buf.length >= 32 && buf.length <= 12 * 1024 * 1024 && !isLikelyHtmlPayload(buf)) {
              const sniffed = detectImageMimeFromMagicBytes(buf);
              const resolvedCt = ct.startsWith('image/') ? ct : sniffed;
              if (resolvedCt) {
                res.setHeader('Content-Type', resolvedCt);
                res.setHeader('X-Content-Type-Options', 'nosniff');
                res.setHeader('Cache-Control', 'private, max-age=3600');
                res.status(200).send(buf);
                return;
              }
            }
          }
        }
      } catch {
        // fallback to public URLs below
      }
    }

    const upstreamCandidates = [
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(rawId)}`,
      `https://drive.google.com/uc?export=view&id=${encodeURIComponent(rawId)}`,
      `https://drive.google.com/uc?export=download&id=${encodeURIComponent(rawId)}`,
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(rawId)}&sz=w1000`
    ];

    for (const candidateUrl of upstreamCandidates) {
      try {
        const upstream = await fetch(candidateUrl, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(12000),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'image/gif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8'
          }
        });
        if (!upstream.ok) continue;
        const ct = String(upstream.headers.get('content-type') || '').toLowerCase();
        if (!(ct.startsWith('image/') || ct === 'application/octet-stream' || !ct)) continue;
        const buf = Buffer.from(await upstream.arrayBuffer());
        if (!buf || buf.length < 32 || buf.length > 12 * 1024 * 1024 || isLikelyHtmlPayload(buf)) continue;
        const sniffed = detectImageMimeFromMagicBytes(buf);
        const resolvedCt = ct.startsWith('image/') ? ct : sniffed;
        if (!resolvedCt) continue;
        res.setHeader('Content-Type', resolvedCt);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.status(200).send(buf);
        return;
      } catch {
        // try next upstream candidate
      }
    }

    res.status(404).send('Drive media unavailable');
  });
}
