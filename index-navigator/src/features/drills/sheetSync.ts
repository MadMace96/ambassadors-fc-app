import { DRILLS_DEFAULT_GIDS, GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from '../../shared/constants.ts';
import { getDrillVideoUrl } from '../../shared/utils/media.ts';
import { isBroadSubCategoryHeading } from './curriculumAnalytics.ts';

export function parseCsvMatrixRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cur.trim());
        cur = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cur.trim());
        rows.push(row);
        row = [];
        cur = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cur.trim());
        rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur.trim());
    rows.push(row);
  }
  return rows;
}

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
    const drillLibrary = ctx.getDrillLibrary();
    const formatTabCategoryLabel = (rawTab: string, rawCellCat: string) => {
      const clean = String(rawTab || rawCellCat || '').trim();
      if (!clean || /^sheet\d+$/i.test(clean)) return 'Technical';
      if (/^warm/i.test(clean)) return 'Warm-Up';
      if (/^tech/i.test(clean)) return 'Technical';
      if (/^fit/i.test(clean)) return 'Fitness';
      return clean;
    };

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

    const ingestDrillMatrix = (matrix: string[][], tabCategoryLabel: string) => {
      if (!Array.isArray(matrix) || !matrix.length) return;
      let headerMap: {
        titleIdx: number;
        catIdx: number;
        subCatIdx: number;
        durIdx: number;
        gifIdx: number;
        tagsIdx: number;
        cpIdx: number;
        notesIdx: number;
      } | null = null;
      let currentSubCategory = '';
      let currentSectionTag = '';

      matrix.forEach((vals, rIdx) => {
        if (!vals || !vals.some(Boolean)) return;
        const lower = vals.map(v => String(v || '').toLowerCase().trim());

        if (
          !headerMap &&
          rIdx <= 2 &&
          lower.some(h => h === 'title' || h === 'drill' || h === 'name' || h === 'gif_url' || h === 'url' || h === 'link')
        ) {
          headerMap = {
            titleIdx: lower.findIndex(h => h.includes('title') || h === 'drill' || h === 'name'),
            catIdx: lower.findIndex(h => /^cat/.test(h)),
            subCatIdx: lower.findIndex(h => h.includes('sub')),
            durIdx: lower.findIndex(h => h.includes('dur') || h.includes('min') || h.includes('time')),
            gifIdx: lower.findIndex(
              h => h.includes('gif') || h.includes('url') || h.includes('diagram') || h.includes('image') || h.includes('link')
            ),
            tagsIdx: lower.findIndex(h => h.includes('tag')),
            cpIdx: lower.findIndex(h => h.includes('coach') || h.includes('point')),
            notesIdx: lower.findIndex(h => h.includes('note') || h.includes('setup') || h.includes('desc'))
          };
          return;
        }

        let titleVal = (headerMap && headerMap.titleIdx >= 0 ? vals[headerMap.titleIdx] : vals[0] || '').trim();
        const rawCat = (headerMap && headerMap.catIdx >= 0 ? vals[headerMap.catIdx] : '').trim();
        const explicitSubCat = (headerMap && headerMap.subCatIdx >= 0 ? vals[headerMap.subCatIdx] : '').trim();
        const rawDur = (headerMap && headerMap.durIdx >= 0 ? vals[headerMap.durIdx] : '15').trim();
        let rawGif = (headerMap && headerMap.gifIdx >= 0 ? vals[headerMap.gifIdx] : vals[1] || '').trim();
        const rawTags = (headerMap && headerMap.tagsIdx >= 0 ? vals[headerMap.tagsIdx] : '').trim();
        const rawCp = (headerMap && headerMap.cpIdx >= 0 ? vals[headerMap.cpIdx] : '').trim();
        const rawNotes = (headerMap && headerMap.notesIdx >= 0 ? vals[headerMap.notesIdx] : '').trim();

        if (!/^(https?:\/\/|drills\/)/i.test(rawGif)) {
          const urlInRow = vals.find(c => /^(https?:\/\/|drills\/)/i.test(String(c || '').trim()));
          rawGif = urlInRow ? urlInRow.trim() : '';
        }

        if (/^(https?:\/\/|drills\/)/i.test(titleVal) && !rawGif) {
          rawGif = titleVal;
          titleVal = '';
        }

        if (titleVal && !rawGif && !/^title$/i.test(titleVal)) {
          if (isBroadSubCategoryHeading(titleVal)) {
            currentSubCategory = titleVal;
            currentSectionTag = '';
          } else {
            currentSectionTag = titleVal;
            if (!currentSubCategory && /pass/i.test(titleVal)) {
              currentSubCategory = 'Passing';
            } else if (!currentSubCategory && /defen/i.test(titleVal)) {
              currentSubCategory = 'Defending';
            } else if (!currentSubCategory && /transition/i.test(titleVal)) {
              currentSubCategory = 'Transition';
            }
          }
          return;
        }

        if (!titleVal && rawGif) {
          const nonUrlText = vals.find(c => c && c.trim() !== rawGif && !/^\d+$/.test(c.trim()));
          if (nonUrlText) {
            titleVal = nonUrlText.trim();
          } else {
            const fileSeg = decodeURIComponent((rawGif.split('/').pop() || '').split('?')[0] || '');
            titleVal =
              fileSeg
                .replace(/\.[^.]+$/, '')
                .replace(/[-_]+/g, ' ')
                .replace(/\b\w/g, ch => ch.toUpperCase()) || 'Drill #' + (sheetDrills.length + 1);
          }
        }

        if (!titleVal || /^title$/i.test(titleVal) || !rawGif) return;

        const finalCat = formatTabCategoryLabel(tabCategoryLabel, rawCat);
        const finalSubCat = explicitSubCat || currentSubCategory || '';
        const dedupeKey = finalCat.toLowerCase() + '|' + titleVal.toLowerCase() + '|' + rawGif.toLowerCase();
        if (seenRecords.has(dedupeKey)) return;
        seenRecords.add(dedupeKey);

        const formattedCp = rawCp.replace(/\s*\|\s*/g, '\n');
        const tagsArr = rawTags ? rawTags.split(/[,#]+/).map(t => t.trim()).filter(Boolean) : [];
        if (currentSectionTag && !tagsArr.some(t => t.toLowerCase() === currentSectionTag.toLowerCase())) {
          tagsArr.unshift(currentSectionTag);
        }

        sheetDrills.push({
          id: 'gs_drill_' + rIdx + '_' + titleVal.toLowerCase().replace(/[^a-z0-9]/g, '_'),
          title: titleVal,
          category: finalCat,
          subCategory: finalSubCat,
          duration: parseInt(rawDur, 10) || 15,
          gifUrl: rawGif,
          tags: tagsArr,
          coachingPoints: formattedCp,
          notes: rawNotes
        });
      });
    };

    const parseHtmlTableIntoDrills = (tbl: Element, tabLabel: string) => {
      if (!tbl) return;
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
      ingestDrillMatrix(matrix, tabLabel);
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
                  parseHtmlTableIntoDrills(tbl, tabTitle);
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
              parseHtmlTableIntoDrills(tbl, tabLabel);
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
                ingestDrillMatrix(matrix, tabLabel);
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
              ingestDrillMatrix(matrix, tabLabel);
            }
          }
        } catch {
          // ignore parse errors
        }
      }
    }

    if (sheetDrills.length > 0) {
      const fp = (arr: Array<Record<string, any>>) =>
        JSON.stringify(
          arr.map(d => [
            d.id,
            d.title,
            d.category,
            d.subCategory,
            d.tags,
            d.gifUrl,
            d.youtubeUrl,
            d.channelName,
            d.channelUrl,
            d.extraLinks,
            d.duration,
            d.coachingPoints,
            d.notes,
            d.customEdited,
            d.isCustomAdded,
            d.deleted
          ])
        );
      const prevFingerprint = fp(drillLibrary);
      const existingByGifOrTitle = new Map<string, Record<string, any>>();
      drillLibrary.forEach(ex => {
        if (!ex) return;
        if (ex.gifUrl) existingByGifOrTitle.set('gif:' + String(ex.gifUrl).toLowerCase(), ex);
        if (ex.title) existingByGifOrTitle.set('title:' + String(ex.title).toLowerCase(), ex);
      });

      const merged = sheetDrills.map(sd => {
        const match =
          existingByGifOrTitle.get('gif:' + String(sd.gifUrl).toLowerCase()) ||
          existingByGifOrTitle.get('title:' + String(sd.title).toLowerCase());
        if (match && match.customEdited) {
          return Object.assign({}, sd, {
            id: match.id || sd.id,
            title: match.title || sd.title,
            category: match.category || sd.category,
            subCategory: match.subCategory !== undefined ? match.subCategory : sd.subCategory,
            duration: match.duration || sd.duration,
            tags: Array.isArray(match.tags) ? match.tags : sd.tags,
            gifUrl: match.gifUrl !== undefined ? match.gifUrl : sd.gifUrl,
            youtubeUrl: match.youtubeUrl || '',
            channelName: match.channelName || '',
            channelUrl: match.channelUrl || '',
            extraLinks: match.extraLinks || '',
            coachingPoints: match.coachingPoints !== undefined ? match.coachingPoints : sd.coachingPoints,
            notes: match.notes !== undefined ? match.notes : sd.notes,
            customEdited: true,
            deleted: Boolean(match.deleted),
            updatedAt: match.updatedAt || Date.now()
          });
        }
        return sd;
      });

      const sheetTitles = new Set(sheetDrills.map(d => String(d.title || '').toLowerCase()));
      const seenMergedCustomKeys = new Set<string>();
      merged.forEach(md => {
        if (!md) return;
        if (md.id) seenMergedCustomKeys.add('id:' + String(md.id).toLowerCase());
        if (md.gifUrl) seenMergedCustomKeys.add('gif:' + String(md.gifUrl).toLowerCase());
        if (md.youtubeUrl) seenMergedCustomKeys.add('yt:' + String(md.youtubeUrl).toLowerCase());
        if (md.title) seenMergedCustomKeys.add('title:' + String(md.title).toLowerCase());
      });
      drillLibrary.forEach(existing => {
        if (!existing) return;
        if (
          !existing.isCustomAdded &&
          !existing.customEdited &&
          !existing.deleted &&
          !existing.isMigratedTechnicalVideo &&
          !existing.gifUrl &&
          !getDrillVideoUrl(existing)
        ) {
          return;
        }
        const tKey = String(existing.title || '').trim().toLowerCase();
        if (!existing.isCustomAdded && !existing.isMigratedTechnicalVideo && sheetTitles.has(tKey)) return;
        const kId = existing.id ? 'id:' + String(existing.id).toLowerCase() : '';
        const kGif = existing.gifUrl ? 'gif:' + String(existing.gifUrl).toLowerCase() : '';
        const exVid = getDrillVideoUrl(existing);
        const kYt = exVid ? 'yt:' + exVid.toLowerCase() : '';
        const kTitle = tKey ? 'title:' + tKey : '';
        if (
          (kId && seenMergedCustomKeys.has(kId)) ||
          (kGif && seenMergedCustomKeys.has(kGif)) ||
          (kYt && seenMergedCustomKeys.has(kYt)) ||
          (kTitle && seenMergedCustomKeys.has(kTitle))
        ) {
          return;
        }
        [kId, kGif, kYt, kTitle].filter(Boolean).forEach(k => seenMergedCustomKeys.add(k));
        merged.push(existing);
      });
      const nextFingerprint = fp(merged);

      if (prevFingerprint !== nextFingerprint) {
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

export async function syncDrillsFromGitHubRepoTask(ctx: {
  drillLibrary: Array<Record<string, any>>;
  persistCurrentTeamState: () => unknown;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  updateWorkspaceBadges: () => void;
}): Promise<void> {
  const discoveredPaths = new Set<string>();
  const branchesToTry = new Set<string>(['main', 'master']);

  try {
    const repoMetaResp = await fetch('https://api.github.com/repos/' + GITHUB_REPO_OWNER + '/' + GITHUB_REPO_NAME);
    if (repoMetaResp.ok) {
      const repoMeta = await repoMetaResp.json();
      if (repoMeta && repoMeta.default_branch) {
        branchesToTry.add(repoMeta.default_branch);
      }
    }
  } catch {
    // ignore errors
  }

  for (const branch of Array.from(branchesToTry)) {
    try {
      const treeUrl =
        'https://api.github.com/repos/' +
        GITHUB_REPO_OWNER +
        '/' +
        GITHUB_REPO_NAME +
        '/git/trees/' +
        encodeURIComponent(branch) +
        '?recursive=1';
      const treeResp = await fetch(treeUrl);
      if (treeResp.ok) {
        const treeData = await treeResp.json();
        const nodes = Array.isArray(treeData.tree) ? treeData.tree : [];
        nodes.forEach((node: any) => {
          if (!node || node.type !== 'blob') return;
          const p = String(node.path || '');
          if (/\.(gif|png|jpg|jpeg|webp)$/i.test(p) && !/^Logo-ambassadors/i.test(p)) {
            if (/drill/i.test(p) || !p.includes('/')) {
              discoveredPaths.add(p);
            }
          }
        });
      }
    } catch {
      // ignore errors
    }

    if (discoveredPaths.size === 0) {
      for (const folder of ['drills', 'Drills', 'assets/drills', 'images/drills']) {
        try {
          const apiUrl =
            'https://api.github.com/repos/' +
            GITHUB_REPO_OWNER +
            '/' +
            GITHUB_REPO_NAME +
            '/contents/' +
            folder +
            '?ref=' +
            encodeURIComponent(branch);
          const resp = await fetch(apiUrl);
          if (resp.ok) {
            const files = await resp.json();
            if (Array.isArray(files)) {
              files.forEach((f: any) => {
                if (f && f.type === 'file' && /\.(gif|png|jpg|jpeg|webp)$/i.test(f.name)) {
                  discoveredPaths.add(f.path || folder + '/' + f.name);
                }
              });
            }
          }
        } catch {
          // ignore errors
        }
      }
    }

    if (discoveredPaths.size === 0) {
      for (const folder of ['drills', 'Drills']) {
        try {
          const htmlUrl = 'https://github.com/' + GITHUB_REPO_OWNER + '/' + GITHUB_REPO_NAME + '/tree/' + encodeURIComponent(branch) + '/' + folder;
          const htmlResp = await fetch(htmlUrl);
          if (htmlResp.ok) {
            const htmlText = await htmlResp.text();
            const regex = new RegExp('(?:' + folder + '|drills)\\/[^"\'<>\\\\\\n]+?\\.(?:gif|png|jpg|jpeg|webp)', 'gi');
            for (const m of htmlText.matchAll(regex)) {
              discoveredPaths.add(decodeURIComponent(m[0]));
            }
          }
        } catch {
          // ignore errors
        }
      }
    }

    if (discoveredPaths.size > 0) break;
  }

  if (discoveredPaths.size > 0) {
    const existingNormalized = new Set(
      ctx.drillLibrary.map(d => {
        const raw = String(d.gifUrl || '')
          .replace(/^https?:\/\/(?:raw\.githubusercontent\.com|github\.com)\/[^/]+\/[^/]+\/(?:blob\/)?[^/]+\//i, '')
          .replace(/^\.?\//, '');
        try {
          return decodeURIComponent(raw).toLowerCase();
        } catch {
          return raw.toLowerCase();
        }
      })
    );
    let added = 0;
    discoveredPaths.forEach(relPath => {
      const cleanPath = String(relPath || '').replace(/^\.?\//, '');
      const normKey = cleanPath.toLowerCase();
      if (!existingNormalized.has(normKey)) {
        existingNormalized.add(normKey);
        const fileName = cleanPath.split('/').pop() || cleanPath;
        const pathParts = cleanPath.split('/');
        const subFolderCat = pathParts.length >= 3 ? pathParts[pathParts.length - 2] : '';
        const mappedCategory = /warm/i.test(subFolderCat) ? 'Warm-Up' : /fit/i.test(subFolderCat) ? 'Fitness' : 'Technical';

        ctx.drillLibrary.push({
          id: 'gh_drill_' + cleanPath.replace(/[^a-z0-9]/gi, '_'),
          title: fileName
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, ch => ch.toUpperCase()),
          category: mappedCategory,
          subCategory: subFolderCat || 'Passing',
          duration: 15,
          tags: ['github-sync', 'gif'].concat(subFolderCat ? [subFolderCat] : []),
          gifUrl: cleanPath,
          coachingPoints: '• Observe movement timing and body shape\n• Execute crisp 1- and 2-touch combinations',
          notes: 'Synced automatically from GitHub (' + cleanPath + ')'
        });
        added++;
      }
    });
    if (added > 0) {
      ctx.persistCurrentTeamState();
      ctx.renderDrillLibrary();
      ctx.renderInBuilderDrillDrawerList();
      ctx.updateWorkspaceBadges();
    }
  }
}
