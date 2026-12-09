import { DRILLS_DEFAULT_GIDS } from '../../shared/constants.ts';
import { syncDrillsFromGitHubRepoTask } from './githubRepoSync.ts';
import {
  ingestDrillMatrix,
  mergeSyncedSheetDrills,
  parseCsvMatrixRows,
  parseHtmlTableIntoDrills
} from './sheetSyncParsers.ts';

export { parseCsvMatrixRows, syncDrillsFromGitHubRepoTask };

export async function syncDrillsFromGoogleSheetTask(ctx: {
  drillsGoogleSheetId: string;
  isDrillsSyncInFlight: boolean;
  setDrillsSyncInFlight: (val: boolean) => void;
  getDrillLibrary: () => Array<Record<string, any>>;
  setDrillLibrary: (next: Array<Record<string, any>>) => void;
  persistCurrentTeamState: () => unknown;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  updateWorkspaceBadges: () => void;
}): Promise<boolean> {
  if (!ctx.drillsGoogleSheetId || ctx.isDrillsSyncInFlight) return false;
  ctx.setDrillsSyncInFlight(true);
  try {
    const targets: Array<{ sheetName: string; gid: string }> = [];
    const seenSheetKeys = new Set<string>();
    const gidToNameMap: Record<string, string> = {};
    const sheetDrills: Array<Record<string, any>> = [];
    const seenRecords = new Set<string>();

    const addTarget = (sheetName: string, gid: string) => {
      const cleanName = String(sheetName || '').trim();
      const cleanGid = String(gid || '').trim();
      const key = cleanGid ? 'gid:' + cleanGid : 'name:' + cleanName.toLowerCase();
      if (!cleanName && !cleanGid) return;
      if (seenSheetKeys.has(key)) return;
      seenSheetKeys.add(key);
      targets.push({ sheetName: cleanName, gid: cleanGid });
    };

    for (const pubEndpoint of ['pubhtml', 'htmlview', 'edit']) {
      try {
        const pubResp = await fetch(
          'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(ctx.drillsGoogleSheetId) + '/' + pubEndpoint + '?cb=' + Date.now(),
          { cache: 'no-store' }
        );
        if (pubResp.ok) {
          const html = await pubResp.text();

          if (typeof DOMParser !== 'undefined') {
            try {
              const doc = new DOMParser().parseFromString(html, 'text/html');
              doc.querySelectorAll('#sheet-menu li, [id^="sheet-button-"]').forEach(li => {
                const idAttr = li.id || '';
                const gidM = idAttr.match(/(\d+)/);
                const anchor = li.querySelector('a');
                const linkHref = anchor ? anchor.getAttribute('href') || '' : '';
                const hrefGidM = linkHref.match(/gid=(\d+)/);
                const gidVal = (hrefGidM && hrefGidM[1]) || (gidM && gidM[1]) || '';
                const tabLabel = (anchor ? anchor.textContent : li.textContent || '').trim();
                if (gidVal && tabLabel) {
                  gidToNameMap[gidVal] = tabLabel;
                  addTarget(tabLabel, gidVal);
                }
              });

              if (pubEndpoint === 'pubhtml' || pubEndpoint === 'htmlview') {
                doc.querySelectorAll('table.waffle').forEach((tbl, tIdx) => {
                  const parentDiv = tbl.closest('div[id]');
                  const divGid = parentDiv ? (parentDiv.id || '').replace(/\D/g, '') : '';
                  const tabTitle = (divGid && gidToNameMap[divGid]) || Object.values(gidToNameMap)[tIdx] || '';
                  parseHtmlTableIntoDrills(tbl, tabTitle, sheetDrills, seenRecords);
                });
              }
            } catch {
              // ignore DOM parse errors
            }
          }

          for (const m of html.matchAll(/items\.push\(\{\s*name:\s*"([^"]+)"[^}]*gid=(\d+)/g)) {
            if (m[1] && m[2]) {
              gidToNameMap[m[2].trim()] = m[1].trim();
              addTarget(m[1].trim(), m[2].trim());
            }
          }
          for (const m of html.matchAll(/\[(\d{4,}),\s*\d+,\s*"([^"\\]+)"/g)) {
            if (m[1] && m[2]) {
              gidToNameMap[m[1].trim()] = m[2].trim();
              addTarget(m[2].trim(), m[1].trim());
            }
          }
          for (const m of html.matchAll(/id="sheet-button-(\d+)"[^>]*><a[^>]*>([^<]+)<\/a>/gi)) {
            if (m[1] && m[2]) {
              gidToNameMap[m[1].trim()] = m[2].trim();
              addTarget(m[2].trim(), m[1].trim());
            }
          }
          for (const m of html.matchAll(/items\.push\(\{\s*name:\s*"([^"]+)"/g)) {
            if (m[1]) addTarget(m[1].trim(), '');
          }
        }
      } catch {
        // ignore network errors
      }
    }

    ['Technical', 'Fitness', 'Warm-Up', 'Warm Up', 'Tactical', 'Scrimmage', 'Sheet1'].forEach(t => addTarget(t, ''));
    DRILLS_DEFAULT_GIDS.forEach(g => addTarget(gidToNameMap[g] || '', g));

    for (const target of targets) {
      let loadedTarget = false;
      const tabLabel = target.sheetName || gidToNameMap[target.gid] || '';
      const queryParam = target.gid ? 'gid=' + encodeURIComponent(target.gid) : 'sheet=' + encodeURIComponent(target.sheetName);

      if (target.gid && typeof DOMParser !== 'undefined') {
        try {
          const singleSheetUrl =
            'https://docs.google.com/spreadsheets/d/' +
            encodeURIComponent(ctx.drillsGoogleSheetId) +
            '/pubhtml/sheet?headers=false&gid=' +
            encodeURIComponent(target.gid) +
            '&cb=' +
            Date.now();
          const sResp = await fetch(singleSheetUrl, { cache: 'no-store' });
          if (sResp.ok) {
            const sHtml = await sResp.text();
            const sDoc = new DOMParser().parseFromString(sHtml, 'text/html');
            const tbl = sDoc.querySelector('table.waffle') || sDoc.querySelector('table');
            if (tbl) {
              const before = sheetDrills.length;
              parseHtmlTableIntoDrills(tbl, tabLabel, sheetDrills, seenRecords);
              if (sheetDrills.length > before) loadedTarget = true;
            }
          }
        } catch {
          // ignore fetch errors
        }
      }

      if (!loadedTarget) {
        try {
          const csvUrl =
            'https://docs.google.com/spreadsheets/d/' +
            encodeURIComponent(ctx.drillsGoogleSheetId) +
            '/gviz/tq?tqx=out:csv&' +
            queryParam +
            '&cb=' +
            Date.now();
          const resp = await fetch(csvUrl, { cache: 'no-store' });
          if (resp.ok) {
            const text = await resp.text();
            if (text && !text.trim().startsWith('<!DOCTYPE')) {
              const matrix = parseCsvMatrixRows(text);
              if (matrix.length > 0) {
                const before = sheetDrills.length;
                ingestDrillMatrix(matrix, tabLabel, sheetDrills, seenRecords);
                if (sheetDrills.length > before) loadedTarget = true;
              }
            }
          }
        } catch {
          // ignore fetch errors
        }
      }

      if (!loadedTarget) {
        try {
          const gvizUrl =
            'https://docs.google.com/spreadsheets/d/' +
            encodeURIComponent(ctx.drillsGoogleSheetId) +
            '/gviz/tq?tqx=out:json&' +
            queryParam +
            '&cb=' +
            Date.now();
          const resp = await fetch(gvizUrl, { cache: 'no-store' });
          if (resp.ok) {
            const text = await resp.text();
            const jsonStr = text.replace(/^[^{]+/, '').replace(/[^}]+$/, '');
            const data = JSON.parse(jsonStr);
            if (data.status !== 'error' && data.table && Array.isArray(data.table.rows)) {
              const cols = (data.table.cols || []).map((c: any) => String((c && c.label) || '').trim());
              const matrix: string[][] = [];
              if (cols.some(Boolean)) matrix.push(cols);
              data.table.rows.forEach((r: any) => {
                const cells = (r && r.c) || [];
                matrix.push(
                  cells.map((c: any) => {
                    if (!c) return '';
                    const vStr = c.v != null ? String(c.v).trim() : '';
                    const fStr = c.f != null ? String(c.f).trim() : '';
                    if (/^https?:\/\//i.test(vStr)) return vStr;
                    if (/^https?:\/\//i.test(fStr)) return fStr;
                    const hrefMatch = fStr.match(/href=["'](https?:\/\/[^"']+)["']/i);
                    if (hrefMatch) return hrefMatch[1];
                    return vStr || fStr;
                  })
                );
              });
              ingestDrillMatrix(matrix, tabLabel, sheetDrills, seenRecords);
            }
          }
        } catch {
          // ignore parse errors
        }
      }
    }

    if (sheetDrills.length > 0) {
      const latestLibrary = ctx.getDrillLibrary();
      const { changed, merged } = mergeSyncedSheetDrills(latestLibrary, sheetDrills);
      if (changed) {
        ctx.setDrillLibrary(merged);
        ctx.persistCurrentTeamState();
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        ctx.updateWorkspaceBadges();
      }
      return true;
    }
    return false;
  } finally {
    ctx.setDrillsSyncInFlight(false);
  }
}
