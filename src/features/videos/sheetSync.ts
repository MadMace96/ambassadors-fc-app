import { GOOGLE_SHEET_ID } from '../../shared/constants.ts';
import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { getLocalTodayIso } from '../../shared/utils/text.ts';
import { parseCsvMatrixRows } from '../drills/sheetSync.ts';
import { deterministicNotificationId } from '../governance/notificationFilter.ts';

const KNOWN_SHEET_VIDEOS_KEY = 'afc_known_sheet_video_keys';

export function canonicalVideoKey(rawUrl: string, titleStr?: string): string {
  const u = String(rawUrl || '').trim();
  const vimeoM = u.match(/vimeo\.com\/(?:manage\/videos\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/|video\/)?(\d+)/i);
  if (vimeoM) return 'vimeo:' + vimeoM[1];
  const ytM = u.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (ytM) return 'yt:' + ytM[1];
  const gdM = u.match(/drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?.*id=)([A-Za-z0-9_-]+)/);
  if (gdM) return 'gd:' + gdM[1];
  return 'url:' + u.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '') + '|' + String(titleStr || '').trim().toLowerCase();
}

let isVideosSyncInFlight = false;
let lastVideosSheetSyncAt = 0;

export async function syncVideosFromGoogleSheetTask(ctx: {
  getVideoLibrary: () => Array<Record<string, any>>;
  setVideoLibrary: (next: Array<Record<string, any>>) => void;
  isTechnicalVideoEntry: (v: Record<string, any>) => boolean;
  mergeMigratedDrillsIntoDrillLibrary: (entries: Array<Record<string, any>>) => void;
  seedTechnicalVimeoDrills: Array<Record<string, any>>;
  persistCurrentTeamState: () => unknown;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  renderVideoLibrary: () => void;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  renderInBuilderVideoPickerList: () => void;
  updateWorkspaceBadges: () => void;
  force?: boolean;
}): Promise<void> {
  if (isVideosSyncInFlight) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!ctx.force && lastVideosSheetSyncAt > 0 && Date.now() - lastVideosSheetSyncAt < 90000) return;
  isVideosSyncInFlight = true;
  try {
    const existingVideos = ctx.getVideoLibrary();
    const seenKeys = new Set<string>();
    const cleanedExisting: Array<Record<string, any>> = [];
    existingVideos.forEach(v => {
      const key = canonicalVideoKey(v.url, v.title);
      if (!v.url || seenKeys.has(key)) return;
      seenKeys.add(key);
      cleanedExisting.push(v);
    });
    ctx.setVideoLibrary(cleanedExisting);

    const sheetTargets: Array<{ type: string; value: string; tabName: string }> = [];
    const seenGids = new Set<string>();
    const seenNames = new Set<string>();
    const parsedCategories = new Set<string>();
    const parsedGids = new Set<string>();
    const freshSheetVideos: Array<Record<string, any>> = [];
    const freshKeys = new Set<string>();

    const EXACT_SHEET_CATEGORIES = [
      '1v1 Technical Drills',
      'Culture',
      'Strikers',
      'Attacking Mids',
      'Center Mids',
      'Center Backs',
      'Full Backs',
      'Goalkeeping'
    ];

    const discoveryUrls = [
      'https://docs.google.com/spreadsheets/d/' + GOOGLE_SHEET_ID + '/pubhtml',
      'https://docs.google.com/spreadsheets/d/' + GOOGLE_SHEET_ID + '/htmlview',
      'https://docs.google.com/spreadsheets/d/' + GOOGLE_SHEET_ID + '/edit'
    ];

    const tabNameByGid: Record<string, string> = {};

    const mapToExactTabCategory = (rawCat: string): string => {
      const clean = String(rawCat || '').trim();
      if (!clean) return '';
      const exact = EXACT_SHEET_CATEGORIES.find(c => c.toLowerCase() === clean.toLowerCase());
      if (exact) return exact;
      const lower = clean.toLowerCase();
      if (lower.includes('1v1') || lower.includes('technical')) return '1v1 Technical Drills';
      if (lower.includes('culture')) return 'Culture';
      if (lower.includes('striker')) return 'Strikers';
      if (lower.includes('attacking')) return 'Attacking Mids';
      if (lower.includes('center mid')) return 'Center Mids';
      if (lower.includes('center back')) return 'Center Backs';
      if (lower.includes('full back')) return 'Full Backs';
      if (lower.includes('goalkeep')) return 'Goalkeeping';
      return '';
    };

    const ingestMatrixRows = (matrixRows: string[][], defaultCategory: string) => {
      if (!Array.isArray(matrixRows) || !matrixRows.length) return;
      let headerMap: { titleIdx: number; catIdx: number; subIdx: number; tagsIdx: number } | null = null;
      matrixRows.forEach((vals, rIdx) => {
        if (!Array.isArray(vals) || !vals.length) return;
        const urlCandidate = vals.find(c => /^https?:\/\//i.test(String(c || '').trim()));
        if (!urlCandidate) {
          if (!headerMap && vals.some(v => /title|name|category|sub|url|link|video|tag/i.test(String(v || '')))) {
            const lower = vals.map(v => String(v || '').toLowerCase());
            headerMap = {
              titleIdx: lower.findIndex(h => /title|name|drill|video/i.test(h) && !/url|link/i.test(h)),
              catIdx: lower.findIndex(h => /^category|main.?cat|topic|type/i.test(h)),
              subIdx: lower.findIndex(h => /sub.?cat|sub|focus|skill/i.test(h)),
              tagsIdx: lower.findIndex(h => /tag|keyword/i.test(h))
            };
          }
          return;
        }

        let titleCandidate = headerMap && headerMap.titleIdx >= 0 ? vals[headerMap.titleIdx] : '';
        const catCandidate = headerMap && headerMap.catIdx >= 0 ? vals[headerMap.catIdx] : '';
        let subCatCandidate = headerMap && headerMap.subIdx >= 0 ? vals[headerMap.subIdx] : '';
        let tagsRaw = headerMap && headerMap.tagsIdx >= 0 ? vals[headerMap.tagsIdx] : '';

        if (!headerMap || (headerMap.titleIdx < 0 && headerMap.catIdx < 0)) {
          const nonUrls = vals.filter(v => v && v !== urlCandidate && !/^\d+$/.test(v));
          if (nonUrls.length >= 2) {
            titleCandidate = nonUrls[0];
            subCatCandidate = nonUrls[1];
            tagsRaw = nonUrls.slice(2).join(',');
          } else if (nonUrls.length === 1) {
            titleCandidate = nonUrls[0];
          }
        }

        titleCandidate = titleCandidate || 'Training Video #' + (freshSheetVideos.length + 1);
        const finalCat = defaultCategory || mapToExactTabCategory(catCandidate) || '1v1 Technical Drills';

        const key = canonicalVideoKey(urlCandidate, titleCandidate);
        if (freshKeys.has(key)) return;
        freshKeys.add(key);

        const existingMatch = cleanedExisting.find(ev => canonicalVideoKey(ev.url, ev.title) === key);
        const tagsArr = tagsRaw
          ? tagsRaw.split(/[,#]+/).map(t => t.trim()).filter(Boolean)
          : existingMatch && Array.isArray(existingMatch.tags)
            ? existingMatch.tags
            : [];

        const targetObj = {
          id: existingMatch ? existingMatch.id : 'gs_vid_' + freshSheetVideos.length + '_' + rIdx,
          title: existingMatch && existingMatch.customEdited && existingMatch.title ? existingMatch.title : titleCandidate,
          category: existingMatch && existingMatch.customEdited ? existingMatch.category : finalCat,
          subCategory: existingMatch && existingMatch.customEdited ? existingMatch.subCategory : subCatCandidate,
          url: urlCandidate,
          tags: tagsArr,
          customEdited: Boolean(existingMatch && existingMatch.customEdited),
          updatedAt: (existingMatch && existingMatch.updatedAt) || 0
        };
        freshSheetVideos.push(targetObj);
      });
    };

    const parseHtmlTableIntoVideos = (tbl: Element, tabTitle: string, gidHint = '') => {
      const cleanTabCat = mapToExactTabCategory(tabTitle);
      const trs = Array.from(tbl.querySelectorAll('tr'));
      const matrix = trs.map(tr => {
        const tds = Array.from(tr.querySelectorAll('td, th'));
        return tds.map(td => {
          const link = td.querySelector('a[href]');
          const href = link ? link.getAttribute('href') || '' : '';
          if (href.includes('google.com/url?')) {
            const qMatch = href.match(/[?&]q=([^&]+)/);
            if (qMatch) {
              try {
                return decodeURIComponent(qMatch[1]);
              } catch {
                // ignore decode errors
              }
            }
          }
          if (/^https?:\/\//i.test(href)) return href;
          return (td.textContent || '').trim();
        });
      });
      const before = freshSheetVideos.length;
      ingestMatrixRows(matrix, cleanTabCat);
      if (freshSheetVideos.length > before) {
        if (cleanTabCat) parsedCategories.add(cleanTabCat);
        if (gidHint) parsedGids.add(gidHint);
      }
    };

    for (const dUrl of discoveryUrls) {
      try {
        const resp = await fetch(dUrl, { cache: 'no-store' });
        if (!resp.ok) continue;
        const html = await resp.text();

        let parsedDoc: Document | null = null;
        if (typeof DOMParser !== 'undefined') {
          try {
            parsedDoc = new DOMParser().parseFromString(html, 'text/html');
            parsedDoc.querySelectorAll('#sheet-menu li, [id^="sheet-button-"]').forEach(li => {
              const idAttr = li.id || '';
              const gidM = idAttr.match(/(\d+)/);
              const anchor = li.querySelector('a');
              const linkHref = anchor ? anchor.getAttribute('href') || '' : '';
              const hrefGidM = linkHref.match(/gid=(\d+)/);
              const gidVal = (hrefGidM && hrefGidM[1]) || (gidM && gidM[1]) || '';
              const tabLabel = (anchor ? anchor.textContent : li.textContent || '').trim();
              if (gidVal && tabLabel) tabNameByGid[gidVal] = tabLabel;
            });
          } catch {
            // ignore DOM parse errors
          }
        }

        for (const m of html.matchAll(/items\.push\(\{\s*name:\s*"([^"]+)"[^}]*gid=(\d+)/g)) {
          const tabName = (m[1] || '').trim();
          const gidVal = (m[2] || '').trim();
          if (gidVal && tabName) tabNameByGid[gidVal] = tabName;
          if (gidVal && !seenGids.has(gidVal)) {
            seenGids.add(gidVal);
            if (tabName) seenNames.add(tabName.toLowerCase());
            sheetTargets.push({ type: 'gid', value: gidVal, tabName });
          }
        }

        for (const m of html.matchAll(/\[(\d{4,}),\s*\d+,\s*"([^"\\]+)"/g)) {
          const gidVal = (m[1] || '').trim();
          const tabName = (m[2] || '').trim();
          if (gidVal && tabName) tabNameByGid[gidVal] = tabName;
          if (gidVal && !seenGids.has(gidVal)) {
            seenGids.add(gidVal);
            if (tabName) seenNames.add(tabName.toLowerCase());
            sheetTargets.push({ type: 'gid', value: gidVal, tabName });
          }
        }

        for (const m of html.matchAll(/id="sheet-button-(\d+)"[^>]*><a[^>]*>([^<]+)<\/a>/gi)) {
          const gidVal = (m[1] || '').trim();
          const tabTitle = (m[2] || '').trim();
          if (gidVal && tabTitle) tabNameByGid[gidVal] = tabTitle;
          if (gidVal && !seenGids.has(gidVal)) {
            seenGids.add(gidVal);
            if (tabTitle) seenNames.add(tabTitle.toLowerCase());
            sheetTargets.push({ type: 'gid', value: gidVal, tabName: tabTitle });
          }
        }

        if ((dUrl.endsWith('/pubhtml') || dUrl.endsWith('/htmlview')) && parsedDoc) {
          parsedDoc.querySelectorAll('table.waffle').forEach((tbl, tIdx) => {
            const parentDiv = tbl.closest('div[id]');
            const divGid = parentDiv ? (parentDiv.id || '').replace(/\D/g, '') : '';
            const tabTitle = (divGid && tabNameByGid[divGid]) || Object.values(tabNameByGid)[tIdx] || '';
            parseHtmlTableIntoVideos(tbl, tabTitle, divGid);
          });
        }

        if (freshSheetVideos.length > 0 && sheetTargets.length > 0) {
          break;
        }
      } catch {
        // ignore network errors
      }
    }

    const fetchCategoryTab = async (tabName: string) => {
      if (parsedCategories.has(tabName)) return;
      let loadedThisTab = false;

      try {
        const csvUrl =
          'https://docs.google.com/spreadsheets/d/' +
          GOOGLE_SHEET_ID +
          '/gviz/tq?tqx=out:csv&sheet=' +
          encodeURIComponent(tabName) +
          '&cb=' +
          Date.now();
        const csvResp = await fetch(csvUrl, { cache: 'no-store' });
        if (csvResp.ok) {
          const csvText = await csvResp.text();
          if (csvText && !csvText.trim().startsWith('<!DOCTYPE') && /https?:\/\//i.test(csvText)) {
            const matrix = parseCsvMatrixRows(csvText);
            const beforeCount = freshSheetVideos.length;
            ingestMatrixRows(matrix, tabName);
            if (freshSheetVideos.length > beforeCount) {
              loadedThisTab = true;
              parsedCategories.add(tabName);
            }
          }
        }
      } catch {
        // ignore network errors
      }

      if (!loadedThisTab && seenNames.size === 0) {
        try {
          const gvizUrl =
            'https://docs.google.com/spreadsheets/d/' +
            GOOGLE_SHEET_ID +
            '/gviz/tq?tqx=out:json&sheet=' +
            encodeURIComponent(tabName) +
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
              ingestMatrixRows(matrix, tabName);
            }
          }
        } catch {
          // ignore network errors
        }
      }
    };

    const categoriesToFetch = EXACT_SHEET_CATEGORIES.filter(cat => !parsedCategories.has(cat));
    if (categoriesToFetch.length > 0) {
      await Promise.allSettled(categoriesToFetch.map(fetchCategoryTab));
    }

    const extraGidTargets = sheetTargets.filter(target => {
      const resolvedTabName = (target.tabName || (target.type === 'gid' ? tabNameByGid[target.value] : '') || '').trim();
      const cleanTabName = mapToExactTabCategory(resolvedTabName);
      return Boolean(
        cleanTabName &&
        target.type === 'gid' &&
        target.value &&
        !parsedGids.has(target.value) &&
        !parsedCategories.has(cleanTabName) &&
        typeof DOMParser !== 'undefined'
      );
    });

    if (extraGidTargets.length > 0) {
      await Promise.allSettled(
        extraGidTargets.map(async target => {
          const resolvedTabName = (target.tabName || tabNameByGid[target.value] || '').trim();
          const cleanTabName = mapToExactTabCategory(resolvedTabName);
          try {
            const singleSheetUrl =
              'https://docs.google.com/spreadsheets/d/' +
              GOOGLE_SHEET_ID +
              '/pubhtml/sheet?headers=false&gid=' +
              encodeURIComponent(target.value);
            const sResp = await fetch(singleSheetUrl, { cache: 'no-store' });
            if (sResp.ok) {
              const sHtml = await sResp.text();
              const sDoc = new DOMParser().parseFromString(sHtml, 'text/html');
              const tbl = sDoc.querySelector('table.waffle') || sDoc.querySelector('table');
              if (tbl) parseHtmlTableIntoVideos(tbl, cleanTabName, target.value);
            }
          } catch {
            // ignore network errors
          }
        })
      );
    }

    lastVideosSheetSyncAt = Date.now();

    if (freshSheetVideos.length > 0) {
      try {
        const allKeys = Array.from(new Set(freshSheetVideos.map(v => canonicalVideoKey(v.url, v.title)).filter(Boolean)));
        const rawKnown = localStorage.getItem(KNOWN_SHEET_VIDEOS_KEY);
        if (rawKnown === null) {
          localStorage.setItem(KNOWN_SHEET_VIDEOS_KEY, JSON.stringify(allKeys));
        } else {
          const parsed = JSON.parse(rawKnown);
          const knownSet = new Set<string>(Array.isArray(parsed) ? parsed : []);
          const added = freshSheetVideos.filter(v => !knownSet.has(canonicalVideoKey(v.url, v.title)));
          if (added.length > 0) {
            localStorage.setItem(KNOWN_SHEET_VIDEOS_KEY, JSON.stringify(allKeys));
            const today = getLocalTodayIso();
            const addedVids = added.filter(v => !ctx.isTechnicalVideoEntry(v));
            const addedTech = added.filter(ctx.isTechnicalVideoEntry);
            if (addedVids.length > 0) {
              const seed = addedVids.map(v => canonicalVideoKey(v.url, v.title)).sort().join('|');
              ctx.publishActivityNotification?.({
                dedupeId: deterministicNotificationId('vid_sheet', seed),
                kind: 'video_posted',
                teamName: '',
                entityId: String(addedVids[0].id || ''),
                entityType: 'video',
                title: addedVids.length === 1 ? 'New Video Posted: ' + (addedVids[0].title || 'Club Video') : addedVids.length + ' New Videos Posted',
                eventDate: today,
                requiredLibraryAccess: 'videos'
              });
            }
            if (addedTech.length > 0) {
              const tSeed = addedTech.map(v => canonicalVideoKey(v.url, v.title)).sort().join('|');
              ctx.publishActivityNotification?.({
                dedupeId: deterministicNotificationId('tech_drill_sheet', tSeed),
                kind: 'drill_posted',
                teamName: '',
                entityId: String(addedTech[0].id || ''),
                entityType: 'drill',
                title: addedTech.length === 1 ? 'New Drill Posted: ' + (addedTech[0].title || 'Technical Drill') : addedTech.length + ' New Drills Posted',
                eventDate: today,
                targetRoles: ['Club Admin', 'Head Coach', 'Assistant Coach'],
                requiredLibraryAccess: 'drills'
              });
              ctx.publishActivityNotification?.({
                dedupeId: deterministicNotificationId('tech_vid_sheet', tSeed),
                kind: 'video_posted',
                teamName: '',
                entityId: String(addedTech[0].id || ''),
                entityType: 'video',
                title: addedTech.length === 1 ? 'New Video Posted: ' + (addedTech[0].title || 'Technical Video') : addedTech.length + ' New Training Videos Posted',
                eventDate: today,
                targetRoles: ['Player', 'Team Manager'],
                requiredLibraryAccess: 'videos'
              });
            }
          }
        }
      } catch {
        /* ignore storage errors */
      }
      const movedTechnicalVideos = freshSheetVideos.filter(ctx.isTechnicalVideoEntry);
      const nonTechnicalVideos = freshSheetVideos.filter(v => !ctx.isTechnicalVideoEntry(v));
      ctx.setVideoLibrary(nonTechnicalVideos);
      ctx.mergeMigratedDrillsIntoDrillLibrary([...movedTechnicalVideos, ...ctx.seedTechnicalVimeoDrills]);
      ctx.persistCurrentTeamState();
      ctx.renderVideoLibrary();
      ctx.renderDrillLibrary();
      ctx.renderInBuilderDrillDrawerList();
      ctx.renderInBuilderVideoPickerList();
      ctx.updateWorkspaceBadges();
    }
  } catch {
    // ignore top-level errors
  } finally {
    isVideosSyncInFlight = false;
  }
}
