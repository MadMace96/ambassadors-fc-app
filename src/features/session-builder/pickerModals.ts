import { getDrillMediaDriveIndex } from '../../core/drillMediaResolver.ts';
import { hasDriveAccessToken, hydrateDriveImagesInContainer } from '../../core/driveOAuthClient.ts';
import { getDrillVideoMeta, getDrillVideoVariations, resolveDrillMediaCandidates } from '../../shared/utils/media.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { extractMonthKeyFromDate, hasVisibleDrillContent, isSessionAlignedWithDocTheme, renderDrillCreatorTagHtml, renderDrillExtraLinksHtml, renderDrillVariationChipsHtml, renderDrillVideoThumbHtml, hydrateVimeoThumbCards } from '../drills/curriculumAnalytics.ts';
import { sortDrillsByOrder } from '../drills/drillOrdering.ts';
import { appendRichBulletLines, richTextToPlainText } from './bulletEditor.ts';
import { createTeamTalkStandardPart, ensureStandardTeamTalkPart, getSessionPartTypeDisplayLabel, isTeamTalkPart } from './templates.ts';

export interface BuilderPickerContext {
  userLibraryAccess: { drills: boolean; videos: boolean };
  getCurrentSessionParts: () => Array<Record<string, any>>;
  setCurrentSessionParts: (parts: Array<Record<string, any>>) => void;
  getDrillLibrary: () => Array<Record<string, any>>;
  getVideoLibrary: () => Array<Record<string, any>>;
  getDrawerSessionAddedCount: () => number;
  setDrawerSessionAddedCount: (count: number) => void;
  getDocThemeForMonth: (monthKey: string) => Record<string, any> | null;
  computeRecommendedDrillsFromGameNotes: () => {
    hasSignals: boolean;
    activeTopics: string[];
    sourceLabel?: string;
    noteSnippet?: string;
    topDrills: Array<{ drill: Record<string, any> }>;
    scoreDrill: (d: Record<string, any>) => { score: number; matchedTopics: string[] };
  };
  appendCoachingLineToPart: (partIdx: number, lineText: string) => void;
  appendDrillToCurrentSession: (drill: Record<string, any>, opts?: Record<string, any>) => boolean;
  openDrillVideoInModal: (drill: Record<string, any>, opts?: Record<string, any>) => void;
  openVideoItemInModal: (video: Record<string, any>, opts?: Record<string, any>) => void;
  openEnlargedDiagramModal: (drill: Record<string, any>) => void;
  markSessionDirty: (dirty: boolean) => void;
  renderSessionParts: () => void;
  onConnectGoogleDrive?: () => Promise<void>;
  showToast: (msg: string) => void;
}

export function populateDrillPickerTargetOptionsView(ctx: BuilderPickerContext, preferredPartIdx = -1): void {
  const targetSel = document.getElementById('drawerInsertTargetSelect');
  if (!targetSel) return;
  const opts = ['<option value="NEW">+ Add as New Activity Block</option>'];
  ctx.getCurrentSessionParts().forEach((p, idx) => {
    if (isTeamTalkPart(p)) return;
    const label = 'Replace Part ' + (idx + 1) + ': ' + (p.title || p.type || 'Activity');
    opts.push('<option value="' + idx + '"' + (idx === preferredPartIdx ? ' selected' : '') + '>' + escapeHtml(label) + '</option>');
  });
  targetSel.innerHTML = opts.join('');
}

export function renderSessionDocThemeBannerView(ctx: BuilderPickerContext): void {
  const docBanner = document.getElementById('sessionDocThemeBanner');
  if (!docBanner) return;
  const sessDate = ((document.getElementById('sessionDateInput') as HTMLInputElement | null) || { value: '' }).value || getLocalTodayIso();
  const monthKey = extractMonthKeyFromDate(sessDate);
  const theme = ctx.getDocThemeForMonth(monthKey);
  if (!theme) {
    docBanner.style.display = 'none';
    docBanner.innerHTML = '';
    return;
  }
  const pseudoSess = {
    title: ((document.getElementById('sessionTitleInput') as HTMLInputElement | null) || { value: '' }).value || '',
    parts: ctx.getCurrentSessionParts()
  };
  const aligned = isSessionAlignedWithDocTheme(pseudoSess, theme);
  docBanner.style.display = 'flex';
  docBanner.innerHTML =
    '<div style="flex:1;min-width:220px;">' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
        '<span class="badge badge-navy">DOC Focus (' + escapeHtml(monthKey) + ')</span>' +
        '<strong style="font-size:0.86rem;color:#0A2647;">' + escapeHtml(theme.title) + '</strong>' +
        '<span class="badge ' + (aligned ? 'badge-emerald' : 'badge-amber') + '">' + (aligned ? 'Aligned &#10003;' : 'Needs Theme Alignment') + '</span>' +
      '</div>' +
      (theme.guidance ? '<div style="font-size:0.74rem;color:#334155;margin-top:3px;">' + escapeHtml(theme.guidance) + '</div>' : '') +
    '</div>' +
    '<button type="button" class="btn btn-outline btn-sm" id="applyDocFocusToTeamTalkBtn" style="background:#ffffff;">+ Apply DOC Focus to Team Talk</button>';

  const applyBtn = document.getElementById('applyDocFocusToTeamTalkBtn');
  if (applyBtn) {
    applyBtn.onclick = () => {
      const updated = ensureStandardTeamTalkPart(ctx.getCurrentSessionParts(), '');
      ctx.setCurrentSessionParts(updated);
      const ttIdx = updated.findIndex(isTeamTalkPart);
      if (ttIdx >= 0) {
        ctx.appendCoachingLineToPart(ttIdx, '• [Club DOC Theme: ' + theme.title + '] ' + (theme.guidance || 'Prioritize monthly technical/tactical focus.'));
      }
      renderSessionDocThemeBannerView(ctx);
    };
  }
}

export function renderSessionGameNotesBannerView(ctx: BuilderPickerContext): void {
  renderSessionDocThemeBannerView(ctx);
  const banner = document.getElementById('sessionGameNotesRecBanner');
  if (!banner) return;
  const rec = ctx.computeRecommendedDrillsFromGameNotes();
  if (!rec.hasSignals || rec.topDrills.length === 0) {
    banner.style.display = 'none';
    banner.innerHTML = '';
    return;
  }
  const topicBadges = rec.activeTopics.slice(0, 4)
    .map(lbl => '<span class="badge badge-emerald" style="background:#dcfce7;color:#065f46;border:1px solid #86efac;">&#9733; ' + escapeHtml(lbl) + '</span>')
    .join('');
  const quickBtns = rec.topDrills.slice(0, 3).map((item, idx) =>
    '<button type="button" class="btn btn-outline btn-sm rec-quick-insert-drill-btn" data-rec-idx="' + idx + '" style="background:#ffffff;border-color:#10b981;color:#065f46;font-size:0.73rem;">+ ' + escapeHtml(item.drill.title) + '</button>'
  ).join('');

  banner.style.display = 'flex';
  banner.innerHTML =
    '<div style="flex:1;min-width:230px;">' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px;">' +
        '<span style="font-size:0.74rem;font-weight:900;color:#065f46;text-transform:uppercase;letter-spacing:0.04em;">&#127919; Recommended Focus from ' + escapeHtml(rec.sourceLabel || 'Game Day Notes') + '</span>' +
        topicBadges +
      '</div>' +
      (rec.noteSnippet
        ? (() => {
            const plainSnippet = richTextToPlainText(rec.noteSnippet).replace(/\s+/g, ' ').trim();
            return plainSnippet
              ? '<div style="font-size:0.75rem;color:#334155;font-style:italic;">"' + escapeHtml(plainSnippet.slice(0, 140)) + (plainSnippet.length > 140 ? '…' : '') + '"</div>'
              : '';
          })()
        : '') +
    '</div>' +
    '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
      quickBtns +
      '<button type="button" class="btn btn-emerald btn-sm" id="bannerOpenRecommendedDrillsBtn">&#9733; Pick Recommended Drills</button>' +
    '</div>';

  banner.querySelectorAll('.rec-quick-insert-drill-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const item = rec.topDrills[parseInt(btn.getAttribute('data-rec-idx') || '-1', 10)];
      if (item && item.drill && ctx.appendDrillToCurrentSession(item.drill, { targetPartIdx: -1 })) {
        ctx.showToast('Inserted recommended drill "' + item.drill.title + '"!');
      }
    };
  });
  const openBtn = document.getElementById('bannerOpenRecommendedDrillsBtn');
  if (openBtn) {
    openBtn.onclick = () => openInBuilderDrillDrawerView(ctx, { targetPartIdx: -1 });
  }
}

export function renderInBuilderDrillDrawerListView(ctx: BuilderPickerContext): void {
  const listBody = document.getElementById('drawerDrillListBody');
  const searchEl = document.getElementById('drawerDrillSearchInput') as HTMLInputElement | null;
  const catEl = document.getElementById('drawerDrillCategoryFilter') as HTMLSelectElement | null;
  const subCatEl = document.getElementById('drawerDrillSubCategoryFilter') as HTMLSelectElement | null;
  const tagEl = document.getElementById('drawerDrillTagFilter') as HTMLSelectElement | null;
  const countBadge = document.getElementById('drawerAddedCountBadge');
  const targetSel = document.getElementById('drawerInsertTargetSelect') as HTMLSelectElement | null;
  const stationSel = document.getElementById('drawerStationLabelSelect') as HTMLSelectElement | null;
  const drawerBanner = document.getElementById('drawerGameNotesBanner');
  const drawerDriveBanner = document.getElementById('drawerDriveAuthBanner');
  const drawerConnectDriveBtn = document.getElementById('drawerConnectDriveBtn') as HTMLButtonElement | null;
  if (!listBody) return;

  if (drawerDriveBanner) {
    const idxState = getDrillMediaDriveIndex();
    const showDrawerDriveBanner =
      ctx.userLibraryAccess.drills &&
      idxState.accessState === 'private' &&
      !hasDriveAccessToken() &&
      typeof ctx.onConnectGoogleDrive === 'function';
    drawerDriveBanner.style.display = showDrawerDriveBanner ? 'flex' : 'none';
    if (drawerConnectDriveBtn) {
      drawerConnectDriveBtn.onclick = showDrawerDriveBanner
        ? async () => {
            const prev = drawerConnectDriveBtn.textContent || 'Connect Google Drive';
            drawerConnectDriveBtn.disabled = true;
            drawerConnectDriveBtn.textContent = 'Connecting...';
            try {
              await ctx.onConnectGoogleDrive!();
            } finally {
              drawerConnectDriveBtn.disabled = false;
              drawerConnectDriveBtn.textContent = prev;
            }
          }
        : null;
    }
  }

  const validDrills = sortDrillsByOrder(ctx.getDrillLibrary().filter(hasVisibleDrillContent));
  const selectedCat = catEl ? catEl.value : 'ALL';
  const selectedSubCat = subCatEl ? subCatEl.value : 'ALL';
  const selectedTag = tagEl ? tagEl.value : 'ALL';

  const categories = Array.from(new Set(validDrills.map(d => d.category).filter(Boolean))).sort();
  if (catEl) {
    catEl.innerHTML = '<option value="ALL">All Categories (' + validDrills.length + ')</option>' +
      categories.map(c => '<option value="' + escapeHtml(c) + '"' + (c === selectedCat ? ' selected' : '') + '>' + escapeHtml(c) + '</option>').join('');
  }
  const catChipsRow = document.getElementById('drawerCategoryChipsRow');
  if (catChipsRow) {
    const chipItems = ['ALL', ...categories];
    catChipsRow.innerHTML = chipItems
      .map(c => {
        const active = c.toLowerCase() === selectedCat.toLowerCase();
        const label = c === 'ALL' ? 'All (' + validDrills.length + ')' : c;
        return (
          '<button type="button" class="drawer-cat-chip' +
          (active ? ' active' : '') +
          '" data-drawer-cat="' +
          escapeHtml(c) +
          '">' +
          escapeHtml(label) +
          '</button>'
        );
      })
      .join('');
    catChipsRow.querySelectorAll('.drawer-cat-chip').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const nextCat = btn.getAttribute('data-drawer-cat') || 'ALL';
        if (catEl) catEl.value = nextCat;
        if (subCatEl) subCatEl.value = 'ALL';
        if (tagEl) tagEl.value = 'ALL';
        renderInBuilderDrillDrawerListView(ctx);
      };
    });
  }

  const scopedByCat = selectedCat === 'ALL'
    ? validDrills
    : validDrills.filter(d => (d.category || '').toLowerCase() === selectedCat.toLowerCase());

  if (subCatEl) {
    const subCats = Array.from(new Set(scopedByCat.map(d => d.subCategory).filter(Boolean))).sort();
    subCatEl.innerHTML = '<option value="ALL">All Subcategories</option>' +
      subCats.map(sc => '<option value="' + escapeHtml(sc) + '"' + (sc === selectedSubCat ? ' selected' : '') + '>' + escapeHtml(sc) + '</option>').join('');
  }

  const scopedBySub = selectedSubCat === 'ALL'
    ? scopedByCat
    : scopedByCat.filter(d => (d.subCategory || '').toLowerCase() === selectedSubCat.toLowerCase());

  if (tagEl) {
    const allTags = Array.from(new Set(
      scopedBySub.flatMap(d => Array.isArray(d.tags) ? d.tags : []).filter(Boolean)
    )).sort();
    tagEl.innerHTML = '<option value="ALL">All #Tags</option>' +
      allTags.map(t => '<option value="' + escapeHtml(t) + '"' + (t === selectedTag ? ' selected' : '') + '>#' + escapeHtml(t) + '</option>').join('');
  }

  const query = (searchEl ? searchEl.value : '').trim().toLowerCase();
  const cat = catEl ? catEl.value : 'ALL';
  const subCat = subCatEl ? subCatEl.value : 'ALL';
  const tagVal = tagEl ? tagEl.value : 'ALL';

  const filtered = validDrills.filter(d => {
    if (cat !== 'ALL' && (d.category || '').toLowerCase() !== cat.toLowerCase()) return false;
    if (subCat !== 'ALL' && (d.subCategory || '').toLowerCase() !== subCat.toLowerCase()) return false;
    if (tagVal !== 'ALL') {
      const dTags = Array.isArray(d.tags) ? d.tags.map((t: string) => t.toLowerCase()) : [];
      if (!dTags.includes(tagVal.toLowerCase())) return false;
    }
    if (!query) return true;
    const varLabels = Array.isArray(d.videoVariations)
      ? d.videoVariations.map((v: any) => String((v && v.label) || '')).filter(Boolean)
      : [];
    return [
      d.title,
      d.category,
      d.subCategory,
      richTextToPlainText(d.coachingPoints),
      richTextToPlainText(d.notes),
      d.channelName,
      d.extraLinks,
      ...varLabels,
      ...(Array.isArray(d.tags) ? d.tags : [])
    ]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });

  const recInfo = ctx.computeRecommendedDrillsFromGameNotes();
  const rankedEntries = filtered.map((d, origIdx) => ({
    drill: d,
    origIdx,
    rec: recInfo.hasSignals ? recInfo.scoreDrill(d) : { score: 0, matchedTopics: [] as string[] }
  }));
  if (recInfo.hasSignals) {
    rankedEntries.sort((a, b) => (b.rec.score - a.rec.score) || (a.origIdx - b.origIdx));
  }
  const recommendedCount = rankedEntries.filter(e => e.rec.score > 0).length;

  if (drawerBanner) {
    if (recInfo.hasSignals && recommendedCount > 0) {
      drawerBanner.style.display = 'block';
      const focusSummary = recInfo.activeTopics.length > 0
        ? recInfo.activeTopics.slice(0, 4).join(' • ')
        : 'Custom Game Note Keywords';
      drawerBanner.innerHTML =
        '<strong>&#9733; Prioritizing ' + recommendedCount + ' recommended drill' + (recommendedCount === 1 ? '' : 's') + ' at the top</strong> for <strong>' + escapeHtml(focusSummary) + '</strong>' +
        (recInfo.sourceLabel ? ' <span style="color:#047857;">(' + escapeHtml(recInfo.sourceLabel) + ')</span>' : '');
    } else {
      drawerBanner.style.display = 'none';
      drawerBanner.innerHTML = '';
    }
  }

  const examplesBar = document.getElementById('drawerSearchExamplesBar');
  if (examplesBar) {
    type SearchRecipe = {
      label: string;
      cat: string;
      sub: string;
      tag: string;
      q: string;
    };
    const recipes: SearchRecipe[] = [];
    const seenKeys = new Set<string>();

    // Example 1: Category + Subcategory
    for (const d of validDrills) {
      if (d.category && d.subCategory) {
        const key = 'cat-sub:' + d.category + ':' + d.subCategory;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          recipes.push({
            label: d.category + ' → ' + d.subCategory,
            cat: d.category,
            sub: d.subCategory,
            tag: 'ALL',
            q: ''
          });
          break;
        }
      }
    }

    // Example 2: Category + #Tag
    for (const d of validDrills) {
      const tags = Array.isArray(d.tags) ? d.tags.filter(Boolean) : [];
      if (d.category && tags.length > 0) {
        const key = 'cat-tag:' + d.category + ':' + tags[0];
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          recipes.push({
            label: d.category + ' + #' + tags[0],
            cat: d.category,
            sub: 'ALL',
            tag: tags[0],
            q: ''
          });
          break;
        }
      }
    }

    // Example 3: Cross-category #Tag only
    const allTagCounts = new Map<string, number>();
    validDrills.forEach(d => {
      (Array.isArray(d.tags) ? d.tags : []).forEach((t: string) => {
        if (t) allTagCounts.set(t, (allTagCounts.get(t) || 0) + 1);
      });
    });
    const topTag = Array.from(allTagCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (topTag) {
      recipes.push({
        label: 'All Categories + #' + topTag,
        cat: 'ALL',
        sub: 'ALL',
        tag: topTag,
        q: ''
      });
    }

    // Example 4: Quick Keyword Search
    if (validDrills.length > 0) {
      const kwSample = validDrills.find(d => String(d.title || '').trim().split(/\s+/).length >= 2);
      const kwWord = kwSample
        ? String(kwSample.title || '').trim().split(/\s+/).find((w: string) => w.length >= 4 && /^[a-z0-9-]+$/i.test(w)) || ''
        : '';
      if (kwWord) {
        recipes.push({
          label: 'Keyword: "' + kwWord + '"',
          cat: 'ALL',
          sub: 'ALL',
          tag: 'ALL',
          q: kwWord
        });
      }
    }

    const hasActiveFilter = Boolean(query || cat !== 'ALL' || subCat !== 'ALL' || tagVal !== 'ALL');
    if (recipes.length > 0 || hasActiveFilter) {
      examplesBar.style.display = 'flex';
      examplesBar.innerHTML =
        '<span style="font-size:0.7rem;font-weight:800;color:#475569;text-transform:uppercase;letter-spacing:0.03em;">Try Search Examples:</span>' +
        recipes
          .slice(0, 4)
          .map(
            (r, rIdx) =>
              '<button type="button" class="btn btn-outline btn-sm drawer-search-recipe-btn" data-ridx="' +
              rIdx +
              '" style="font-size:0.7rem;padding:2px 8px;border-radius:7px;">' +
              escapeHtml(r.label) +
              '</button>'
          )
          .join('') +
        (hasActiveFilter
          ? '<button type="button" class="btn btn-outline btn-sm" id="drawerResetFiltersBtn" style="font-size:0.7rem;padding:2px 8px;border-radius:7px;margin-left:auto;color:#dc2626;border-color:#fca5a5;">Reset Filters (' +
            rankedEntries.length +
            ')</button>'
          : '<span style="margin-left:auto;font-size:0.71rem;font-weight:700;color:#64748b;">Showing ' +
            rankedEntries.length +
            ' drill' +
            (rankedEntries.length === 1 ? '' : 's') +
            '</span>');

      examplesBar.querySelectorAll('.drawer-search-recipe-btn').forEach(node => {
        const btn = node as HTMLButtonElement;
        btn.onclick = () => {
          const r = recipes[parseInt(btn.getAttribute('data-ridx') || '-1', 10)];
          if (!r) return;
          if (searchEl) searchEl.value = r.q;
          if (catEl) catEl.value = r.cat;
          renderInBuilderDrillDrawerListView(ctx);
          if (subCatEl && r.sub !== 'ALL') subCatEl.value = r.sub;
          if (tagEl && r.tag !== 'ALL') tagEl.value = r.tag;
          renderInBuilderDrillDrawerListView(ctx);
        };
      });

      const resetBtn = document.getElementById('drawerResetFiltersBtn');
      if (resetBtn) {
        resetBtn.onclick = () => {
          if (searchEl) searchEl.value = '';
          if (catEl) catEl.value = 'ALL';
          if (subCatEl) subCatEl.value = 'ALL';
          if (tagEl) tagEl.value = 'ALL';
          renderInBuilderDrillDrawerListView(ctx);
        };
      }
    } else {
      examplesBar.style.display = 'none';
      examplesBar.innerHTML = '';
    }
  }

  const currentParts = ctx.getCurrentSessionParts();
  const titlesInSession = new Set(currentParts.map(p => String(p.title || '').trim().toLowerCase()));
  const isReplacing = targetSel && targetSel.value !== 'NEW';

  listBody.innerHTML = rankedEntries.length === 0
    ? '<div style="grid-column:1/-1;text-align:center;padding:32px 12px;color:#64748b;font-size:0.86rem;">No drills match your search or filter.</div>'
    : rankedEntries.map((entry, idx) => {
        const d = entry.drill;
        const isRecommended = entry.rec.score > 0;
        const gifRes = resolveDrillMediaCandidates({
          gifUrl: d.gifUrl,
          driveFileId: d.driveFileId,
          driveFileName: d.driveFileName,
          title: d.title
        });
        const resolvedGif = gifRes.candidates[0] || '';
        const vMeta = getDrillVideoMeta(d);
        const variations = getDrillVideoVariations(d);
        const alreadyInPlan = titlesInSession.has(String(d.title || '').trim().toLowerCase());
        const varChipsHtml = renderDrillVariationChipsHtml(d, 'drawer-var-chip-btn', 'data-drawer-vid-idx', idx);
        const tagsHtml = (Array.isArray(d.tags) ? d.tags : [])
          .map((t: string) => '<span class="tag-chip" style="font-size:0.65rem;">#' + escapeHtml(t) + '</span>').join('');
        return '<div class="drawer-drill-card' + (isRecommended ? ' recommended-drill' : '') + '" style="background:#ffffff;justify-content:space-between;">' +
          '<div>' +
            '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
              '<div>' +
                '<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:4px;">' +
                  (isRecommended
                    ? '<span class="badge badge-emerald" style="background:#10b981;color:#ffffff;">&#9733; Recommended' +
                      (entry.rec.matchedTopics.length > 0 ? ': ' + escapeHtml(entry.rec.matchedTopics[0]) : '') +
                      '</span>'
                    : '') +
                  '<span class="badge badge-navy">' + escapeHtml(d.category || 'Technical') + '</span>' +
                  (d.subCategory ? '<span class="badge badge-amber">' + escapeHtml(d.subCategory) + '</span>' : '') +
                  (vMeta ? '<span class="badge badge-red">' + vMeta.badgeText + (variations.length > 1 ? ' (' + variations.length + ')' : '') + '</span>' : '') +
                  renderDrillCreatorTagHtml(d) +
                  '<span style="font-size:0.71rem;font-weight:800;color:#64748b;">' + (d.duration || 15) + ' min</span>' +
                  (alreadyInPlan ? '<span class="badge badge-emerald">&#10003; In Plan</span>' : '') +
                '</div>' +
                '<div style="font-size:0.9rem;font-weight:900;color:#0A2647;line-height:1.25;">' + escapeHtml(d.title) + '</div>' +
              '</div>' +
            '</div>' +
            (vMeta ? renderDrillVideoThumbHtml(d, 'data-drawer-vid-idx="' + idx + '"', true) : '') +
            varChipsHtml +
            (resolvedGif
              ? '<div class="gif-preview-wrap drawer-enlarge-gif-btn" data-didx="' + idx + '" style="margin-bottom:8px;" title="Click to preview full GIF">' +
                  '<img src="' + escapeHtml(resolvedGif) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-raw-path="' + escapeHtml(d.gifUrl || '') + '" data-drive-id="' + escapeHtml(gifRes.driveFileId || d.driveFileId || '') + '" data-drive-name="' + escapeHtml(d.driveFileName || '') + '" data-drill-title="' + escapeHtml(d.title || '') + '" data-fallback-step="0" onerror="handleDrillGifError(this, this.getAttribute(\'data-raw-path\'))" alt="' + escapeHtml(d.title) + '" class="gif-preview-img" style="max-height:145px;">' +
                  '<span class="gif-enlarge-hint">&#128269; Preview</span>' +
                '</div>'
              : '') +
            renderDrillExtraLinksHtml(d.extraLinks) +
            (tagsHtml ? '<div style="margin-bottom:8px;">' + tagsHtml + '</div>' : '') +
          '</div>' +
          '<button type="button" class="btn btn-emerald btn-sm drawer-add-drill-btn" data-didx="' + idx + '" style="width:100%;justify-content:center;">' +
            (isReplacing ? '&#8644; Replace Block With Drill' : '+ Insert Into Session') +
          '</button>' +
        '</div>';
      }).join('');

  hydrateVimeoThumbCards(listBody);
  void hydrateDriveImagesInContainer(listBody);

  listBody.querySelectorAll('.drill-video-thumb-card[data-drawer-vid-idx], .drawer-var-chip-btn[data-drawer-vid-idx]').forEach(el => {
    (el as HTMLElement).onclick = () => {
      const entry = rankedEntries[parseInt(el.getAttribute('data-drawer-vid-idx') || '-1', 10)];
      const d = entry && entry.drill;
      const varIdxRaw = el.getAttribute('data-var-idx');
      const variationIndex = varIdxRaw !== null ? parseInt(varIdxRaw, 10) : 0;
      if (d) ctx.openDrillVideoInModal(d, { previewOnly: true, variationIndex });
    };
  });

  listBody.querySelectorAll('.drawer-add-drill-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const entry = rankedEntries[parseInt(btn.getAttribute('data-didx') || '-1', 10)];
      const d = entry && entry.drill;
      if (!d) return;
      const rawTarget = targetSel ? targetSel.value : 'NEW';
      const targetPartIdx = rawTarget === 'NEW' ? -1 : parseInt(rawTarget, 10);
      const stationPrefix = stationSel ? stationSel.value : '';
      if (ctx.appendDrillToCurrentSession(d, { targetPartIdx, stationPrefix })) {
        const nextCount = ctx.getDrawerSessionAddedCount() + 1;
        ctx.setDrawerSessionAddedCount(nextCount);
        if (targetPartIdx >= 0) {
          ctx.showToast('Updated Part ' + (targetPartIdx + 1) + ' with "' + d.title + '"!');
          const backdrop = document.getElementById('inBuilderDrillDrawerBackdrop');
          if (backdrop) backdrop.classList.remove('open');
        } else {
          if (countBadge) {
            countBadge.textContent = '✓ ' + nextCount + ' drill' + (nextCount === 1 ? '' : 's') + ' inserted into session';
          }
          ctx.showToast('Inserted "' + d.title + '" into Session Plan!');
          populateDrillPickerTargetOptionsView(ctx, -1);
          renderInBuilderDrillDrawerListView(ctx);
        }
      }
    };
  });

  listBody.querySelectorAll('.drawer-enlarge-gif-btn').forEach(wrap => {
    (wrap as HTMLElement).onclick = () => {
      const entry = rankedEntries[parseInt(wrap.getAttribute('data-didx') || '-1', 10)];
      const d = entry && entry.drill;
      if (d) ctx.openEnlargedDiagramModal(d);
    };
  });
}

export function openInBuilderDrillDrawerView(ctx: BuilderPickerContext, opts: { targetPartIdx?: number; presetCategory?: string } = {}): void {
  if (!ctx.userLibraryAccess.drills) {
    ctx.showToast('Drill Library is locked for your account.');
    return;
  }
  const backdrop = document.getElementById('inBuilderDrillDrawerBackdrop');
  const countBadge = document.getElementById('drawerAddedCountBadge');
  const catEl = document.getElementById('drawerDrillCategoryFilter') as HTMLSelectElement | null;
  const subCatEl = document.getElementById('drawerDrillSubCategoryFilter') as HTMLSelectElement | null;
  const tagEl = document.getElementById('drawerDrillTagFilter') as HTMLSelectElement | null;
  const stationEl = document.getElementById('drawerStationLabelSelect') as HTMLSelectElement | null;
  const modalTitle = document.getElementById('inBuilderDrillModalTitle');
  if (!backdrop) return;

  ctx.setDrawerSessionAddedCount(0);
  const targetPartIdx = typeof opts.targetPartIdx === 'number' ? opts.targetPartIdx : -1;
  populateDrillPickerTargetOptionsView(ctx, targetPartIdx);

  const parts = ctx.getCurrentSessionParts();
  if (modalTitle) {
    modalTitle.textContent = targetPartIdx >= 0
      ? ('Pick Drill for Part ' + (targetPartIdx + 1) + ' (' + ((parts[targetPartIdx] && parts[targetPartIdx].type) || 'Activity') + ')')
      : 'Pick & Insert Drill From Library';
  }
  if (stationEl) stationEl.value = '';
  if (subCatEl) subCatEl.value = 'ALL';
  if (tagEl) tagEl.value = 'ALL';

  renderInBuilderDrillDrawerListView(ctx);

  if (catEl && opts.presetCategory) {
    const wanted = String(opts.presetCategory).toLowerCase();
    const matchingOpt = Array.from(catEl.options).find(o => o.value.toLowerCase() === wanted);
    if (matchingOpt) {
      catEl.value = matchingOpt.value;
    } else {
      catEl.value = 'ALL';
    }
    renderInBuilderDrillDrawerListView(ctx);
  } else if (catEl && !opts.presetCategory) {
    catEl.value = 'ALL';
    renderInBuilderDrillDrawerListView(ctx);
  }

  const morePanel = document.getElementById('drawerMoreFiltersPanel');
  const moreToggleBtn = document.getElementById('drawerMoreFiltersToggleBtn');
  if (morePanel && moreToggleBtn) {
    const keepExpanded = targetPartIdx >= 0;
    morePanel.style.display = keepExpanded ? 'block' : 'none';
    moreToggleBtn.setAttribute('aria-expanded', keepExpanded ? 'true' : 'false');
  }

  if (countBadge) {
    countBadge.textContent = targetPartIdx >= 0
      ? 'Click "Replace Block With Drill" to fill Part ' + (targetPartIdx + 1)
      : 'Click "+ Insert Into Session" to add to your session plan';
  }
  backdrop.classList.add('open');
  const searchInp = document.getElementById('drawerDrillSearchInput') as HTMLInputElement | null;
  if (searchInp) setTimeout(() => searchInp.focus(), 40);
}

export function insertVideoClipIntoSessionTask(
  ctx: BuilderPickerContext,
  videoItem: Record<string, any>,
  targetVal: string,
  cueText: string
): boolean {
  if (!videoItem) return false;
  const parts = ctx.getCurrentSessionParts();
  let targetIdx = -1;
  if (targetVal === 'TEAMTALK_AUTO' || targetVal === 'WARMUP_AUTO' || !targetVal) {
    targetIdx = parts.findIndex(isTeamTalkPart);
    if (targetIdx === -1) {
      parts.unshift(createTeamTalkStandardPart());
      targetIdx = 0;
    }
  } else {
    targetIdx = parseInt(targetVal, 10);
  }

  const part = parts[targetIdx];
  if (!part) return false;
  if (!Array.isArray(part.teamTalkVideos)) part.teamTalkVideos = [];

  part.teamTalkVideos.push({
    id: 'ttvid_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    title: videoItem.title || 'Film Clip',
    category: videoItem.category || 'Video Library',
    subCategory: videoItem.subCategory || '',
    url: videoItem.url || '',
    cue: String(cueText || '').trim(),
    tags: Array.isArray(videoItem.tags) ? videoItem.tags.slice() : []
  });

  if (cueText && String(cueText).trim()) {
    const line = '[Film: ' + (videoItem.title || 'Clip') + '] ' + String(cueText).trim();
    part.coachingPoints = appendRichBulletLines(part.coachingPoints || '', [line]).html;
  }

  ctx.markSessionDirty(true);
  ctx.renderSessionParts();
  return true;
}

export function renderInBuilderVideoPickerListView(ctx: BuilderPickerContext): void {
  const listBody = document.getElementById('inBuilderVideoListBody');
  const searchEl = document.getElementById('inBuilderVideoSearchInput') as HTMLInputElement | null;
  const catEl = document.getElementById('inBuilderVideoCategoryFilter') as HTMLSelectElement | null;
  const subEl = document.getElementById('inBuilderVideoSubCategoryFilter') as HTMLSelectElement | null;
  const targetSel = document.getElementById('inBuilderVideoTargetSelect') as HTMLSelectElement | null;
  const cueInp = document.getElementById('inBuilderVideoCueInput') as HTMLInputElement | null;
  const statusBadge = document.getElementById('inBuilderVideoStatusBadge');
  if (!listBody) return;

  const videoLibrary = ctx.getVideoLibrary();
  const selectedCat = catEl ? catEl.value : 'ALL';
  const selectedSub = subEl ? subEl.value : 'ALL';
  const query = (searchEl ? searchEl.value : '').trim().toLowerCase();

  if (catEl) {
    const cats = Array.from(new Set(videoLibrary.map(v => v.category).filter(Boolean))).sort();
    catEl.innerHTML = '<option value="ALL">All Categories (' + videoLibrary.length + ')</option>' +
      cats.map(c => '<option value="' + escapeHtml(c) + '"' + (c === selectedCat ? ' selected' : '') + '>' + escapeHtml(c) + '</option>').join('');
  }
  if (subEl) {
    const scoped = selectedCat === 'ALL'
      ? videoLibrary
      : videoLibrary.filter(v => (v.category || '').toLowerCase() === selectedCat.toLowerCase());
    const subs = Array.from(new Set(scoped.map(v => v.subCategory).filter(Boolean))).sort();
    subEl.innerHTML = '<option value="ALL">All Sub-Categories</option>' +
      subs.map(s => '<option value="' + escapeHtml(s) + '"' + (s === selectedSub ? ' selected' : '') + '>' + escapeHtml(s) + '</option>').join('');
  }

  const filtered = videoLibrary.filter(v => {
    if (selectedCat !== 'ALL' && (v.category || '').toLowerCase() !== selectedCat.toLowerCase()) return false;
    if (selectedSub !== 'ALL' && (v.subCategory || '') !== selectedSub) return false;
    if (!query) return true;
    return [v.title, v.category, v.subCategory, ...(Array.isArray(v.tags) ? v.tags : [])].join(' ').toLowerCase().includes(query);
  });

  listBody.innerHTML = filtered.length === 0
    ? '<div style="grid-column:1/-1;text-align:center;padding:32px 12px;color:#64748b;font-size:0.86rem;">No videos match your search or filter.</div>'
    : filtered.map((vid, idx) => {
        const tagsHtml = (Array.isArray(vid.tags) ? vid.tags : []).map((t: string) => '<span class="tag-chip" style="font-size:0.65rem;">#' + escapeHtml(t) + '</span>').join('');
        return '<div class="drawer-drill-card" style="background:#ffffff;justify-content:space-between;">' +
          '<div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;">' +
              '<span class="badge badge-navy">' + escapeHtml(vid.category || 'Film') + '</span>' +
              (vid.subCategory ? '<span class="badge badge-amber">' + escapeHtml(vid.subCategory) + '</span>' : '') +
            '</div>' +
            '<div style="font-size:0.9rem;font-weight:900;color:#0A2647;line-height:1.25;margin-bottom:6px;">' + escapeHtml(vid.title || 'Training Video') + '</div>' +
            (tagsHtml ? '<div style="margin-bottom:8px;">' + tagsHtml + '</div>' : '') +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="btn btn-outline btn-sm inbuilder-preview-vid-btn" data-vidx="' + idx + '" style="flex:1;justify-content:center;">&#9654; Preview</button>' +
            '<button type="button" class="btn btn-emerald btn-sm inbuilder-insert-vid-btn" data-vidx="' + idx + '" style="flex:1;justify-content:center;">+ Team Talk Video</button>' +
          '</div>' +
        '</div>';
      }).join('');

  listBody.querySelectorAll('.inbuilder-preview-vid-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const vid = filtered[parseInt(btn.getAttribute('data-vidx') || '-1', 10)];
      if (vid) ctx.openVideoItemInModal(vid);
    };
  });

  listBody.querySelectorAll('.inbuilder-insert-vid-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const vid = filtered[parseInt(btn.getAttribute('data-vidx') || '-1', 10)];
      const targetVal = targetSel ? targetSel.value : 'TEAMTALK_AUTO';
      const cueText = cueInp ? cueInp.value : '';
      if (insertVideoClipIntoSessionTask(ctx, vid, targetVal, cueText)) {
        if (cueInp) cueInp.value = '';
        if (statusBadge) statusBadge.textContent = '✓ Attached "' + (vid.title || 'Film Clip') + '" to Session Focus & Team Talk';
        ctx.showToast('Attached "' + (vid.title || 'Film Clip') + '" to Team Talk!');
      }
    };
  });
}

export function openInBuilderVideoPickerModalView(ctx: BuilderPickerContext, preferredPartIdx = -1): void {
  if (!ctx.userLibraryAccess.videos) {
    ctx.showToast('Video Library is locked for your account.');
    return;
  }
  const modal = document.getElementById('inBuilderVideoPickerModal');
  const targetSel = document.getElementById('inBuilderVideoTargetSelect') as HTMLSelectElement | null;
  const cueInp = document.getElementById('inBuilderVideoCueInput') as HTMLInputElement | null;
  const statusBadge = document.getElementById('inBuilderVideoStatusBadge');
  if (!modal) return;

  if (targetSel) {
    const options = ['<option value="TEAMTALK_AUTO">Session Focus &amp; Team Talk Block (Create if Needed)</option>'];
    ctx.getCurrentSessionParts().forEach((p, idx) => {
      const isSelected = preferredPartIdx >= 0 ? (idx === preferredPartIdx) : false;
      options.push('<option value="' + idx + '"' + (isSelected ? ' selected' : '') + '>Part ' + (idx + 1) + ': ' + escapeHtml(p.title || getSessionPartTypeDisplayLabel(p.type) || 'Activity') + '</option>');
    });
    targetSel.innerHTML = options.join('');
  }
  if (cueInp) cueInp.value = '';
  if (statusBadge) statusBadge.textContent = 'Preview or attach clips straight into Session Focus & Team Talk';

  renderInBuilderVideoPickerListView(ctx);
  modal.classList.add('open');
  const searchInp = document.getElementById('inBuilderVideoSearchInput') as HTMLInputElement | null;
  if (searchInp) setTimeout(() => searchInp.focus(), 40);
}
