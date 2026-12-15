import { DRILLS_DEFAULT_GIDS } from '../../shared/constants.ts';
import { linkDrillsAgainstDriveIndex } from './driveFolderSync.ts';
import { syncDrillsFromGitHubRepoTask } from './githubRepoSync.ts';
import {
  ingestDrillMatrix,
  mergeSyncedSheetDrills,
  parseCsvMatrixRows,
  parseHtmlTableIntoDrills
} from './sheetSyncParsers.ts';

import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { getLocalTodayIso } from '../../shared/utils/text.ts';
import { deterministicNotificationId } from '../governance/notificationFilter.ts';

export { parseCsvMatrixRows, syncDrillsFromGitHubRepoTask };

const KNOWN_SHEET_DRILLS_KEY = 'afc_known_sheet_drill_keys';
let lastDrillsSheetSyncAt = 0;
let lastDrillsSheetSyncId = '';

export async function syncDrillsFromGoogleSheetTask(ctx: {
  drillsGoogleSheetId: string;
  isDrillsSyncInFlight: boolean;
  setDrillsSyncInFlight: (val: boolean) => void;
  getDrillLibrary: () => Array<Record<string, any>>;
  setDrillLibrary: (next: Array<Record<string, any>>) => void;
  persistCurrentTeamState: () => unknown;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  renderSessionParts?: () => void;
  updateWorkspaceBadges: () => void;
  force?: boolean;
}): Promise<boolean> {
  if (!ctx.drillsGoogleSheetId || ctx.isDrillsSyncInFlight) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const nowTs = Date.now();
  if (
    !ctx.force &&
    lastDrillsSheetSyncId === ctx.drillsGoogleSheetId &&
    lastDrillsSheetSyncAt > 0 &&
    nowTs - lastDrillsSheetSyncAt < 90000
  ) {
    return false;
  }
  ctx.setDrillsSyncInFlight(true);
  try {
    const drillLibrary = ctx.getDrillLibrary();
    const targets: Array<{ sheetName: string; gid: string }> = [];
    const seenSheetKeys = new Set<string>();
    const seenSheetNamesLower = new Set<string>();
    const parsedTabKeys = new Set<string>();
    const gidToNameMap: Record<string, string> = {};
    const sheetDrills: Array<Record<string, any>> = [];
    const seenRecords = new Set<string>();

    const addTarget = (sheetName: string, gid: string) => {
      const cleanName = String(sheetName || '').trim();
      const cleanGid = String(gid || '').trim();
      const nameLower = cleanName.toLowerCase();
      const key = cleanGid ? 'gid:' + cleanGid : 'name:' + nameLower;
      if (!cleanName && !cleanGid) return;
      if (seenSheetKeys.has(key)) return;
      if (!cleanGid && nameLower && seenSheetNamesLower.has(nameLower)) return;
      seenSheetKeys.add(key);
      if (nameLower) seenSheetNamesLower.add(nameLower);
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
                  const before = sheetDrills.length;
                  parseHtmlTableIntoDrills(tbl, tabTitle, sheetDrills, seenRecords);
                  if (sheetDrills.length > before) {
                    if (divGid) parsedTabKeys.add('gid:' + divGid);
                    if (tabTitle) parsedTabKeys.add('name:' + tabTitle.trim().toLowerCase());
                  }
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

          if (sheetDrills.length > 0 && targets.length > 0) {
            break;
          }
        }
      } catch {
        // ignore network errors
      }
    }

    if (targets.length === 0) {
      ['Technical', 'Fitness', 'Warm-Up', 'Tactical', 'Scrimmage', 'Sheet1'].forEach(t => addTarget(t, ''));
      DRILLS_DEFAULT_GIDS.forEach(g => addTarget(gidToNameMap[g] || '', g));
    } else {
      DRILLS_DEFAULT_GIDS.forEach(g => addTarget(gidToNameMap[g] || '', g));
    }

    const remainingTargets = targets.filter(target => {
      const tabLabel = (target.sheetName || gidToNameMap[target.gid] || '').trim();
      const byGid = target.gid && parsedTabKeys.has('gid:' + target.gid);
      const byName = tabLabel && parsedTabKeys.has('name:' + tabLabel.toLowerCase());
      return !byGid && !byName;
    });

    const fetchSingleTarget = async (target: { sheetName: string; gid: string }) => {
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

      if (!loadedTarget && targets.length <= 4) {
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
    };

    if (remainingTargets.length > 0) {
      await Promise.allSettled(remainingTargets.map(fetchSingleTarget));
    }

    lastDrillsSheetSyncAt = Date.now();
    lastDrillsSheetSyncId = ctx.drillsGoogleSheetId;

    if (sheetDrills.length > 0) {
      const keyOf = (d: Record<string, any>) =>
        (String(d.title || '').trim() + '|' + String(d.videoUrl || d.youtubeUrl || d.gifUrl || '').trim()).toLowerCase();
      const allKeys = Array.from(new Set(sheetDrills.map(keyOf).filter(Boolean)));
      try {
        const rawKnown = localStorage.getItem(KNOWN_SHEET_DRILLS_KEY);
        if (rawKnown === null) {
          localStorage.setItem(KNOWN_SHEET_DRILLS_KEY, JSON.stringify(allKeys));
        } else {
          const parsed = JSON.parse(rawKnown);
          const knownSet = new Set<string>(Array.isArray(parsed) ? parsed : []);
          const added = sheetDrills.filter(d => {
            const k = keyOf(d);
            return Boolean(k && !knownSet.has(k));
          });
          if (added.length > 0) {
            localStorage.setItem(KNOWN_SHEET_DRILLS_KEY, JSON.stringify(allKeys));
            const newSeed = added.map(keyOf).sort().join('|');
            ctx.publishActivityNotification?.({
              dedupeId: deterministicNotificationId('drill_sheet', newSeed),
              kind: 'drill_posted',
              teamName: '',
              entityId: String(added[0].id || added[0].title || ''),
              entityType: 'drill',
              title:
                added.length === 1
                  ? 'New Drill Posted: ' + (added[0].title || 'Training Drill')
                  : added.length + ' New Drills Posted to Library',
              eventDate: getLocalTodayIso(),
              targetRoles: ['Club Admin', 'Head Coach', 'Assistant Coach'],
              requiredLibraryAccess: 'drills'
            });
          }
        }
      } catch {
        /* ignore storage errors */
      }
      const { changed, merged } = mergeSyncedSheetDrills(drillLibrary, sheetDrills);
      const linkStats = linkDrillsAgainstDriveIndex(merged);
      if (changed || linkStats.updatedExistingCount > 0) {
        ctx.setDrillLibrary(merged);
        ctx.persistCurrentTeamState();
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        if (typeof ctx.renderSessionParts === 'function') {
          ctx.renderSessionParts();
        }
        ctx.updateWorkspaceBadges();
      }
      return true;
    }
    return false;
  } finally {
    ctx.setDrillsSyncInFlight(false);
  }
}
