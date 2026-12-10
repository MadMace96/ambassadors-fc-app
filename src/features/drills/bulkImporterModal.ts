import type { ClubTaxonomyConfig } from '../../shared/contracts.ts';
import {
  deriveChannelLabelFromUrl,
  extractVimeoMeta,
  extractYouTubeMeta,
  getDrillVideoUrl,
  isDirectVideoFile,
  sanitizeExternalHttpUrl
} from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { buildTaxonomyAuditList, populateTaxonomyDatalists } from '../governance/clubTaxonomy.ts';

export interface BulkImporterItem {
  title: string;
  url: string;
  thumbUrl: string;
  channelName: string;
  channelUrl: string;
  category: string;
  subCategory: string;
  tags: string[];
  coachingPoints: string;
  alreadyInLibrary: boolean;
  selected: boolean;
}

export interface BulkImporterControllerContext {
  getIsClubAdmin: () => boolean;
  getDrillLibrary: () => Array<Record<string, any>>;
  getClubTaxonomy?: () => ClubTaxonomyConfig;
  onTaxonomyEntriesUsed?: (entry: { category?: string; subCategory?: string; tags?: string[] }) => void;
  rememberRecentDrillTags: (tags: string[]) => void;
  persistCurrentTeamState: () => unknown;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  updateWorkspaceBadges: () => void;
  showToast: (msg: string) => void;
}

export function initBulkImporterModalController(ctx: BulkImporterControllerContext): void {
  const adminBulkImportBtn = document.getElementById('adminBulkImportDrillsBtn');
  const bulkImportModal = document.getElementById('bulkImportDrillsModal');
  const bulkUrlInp = document.getElementById('bulkImportSourceUrlInput') as HTMLInputElement | null;
  const bulkFetchBtn = document.getElementById('bulkImportFetchBtn') as HTMLButtonElement | null;
  const bulkCatSel = document.getElementById('bulkImportDefaultCategory') as HTMLSelectElement | null;
  const bulkSubInp = document.getElementById('bulkImportDefaultSubCategory') as HTMLInputElement | null;
  const bulkTagsInp = document.getElementById('bulkImportDefaultTags') as HTMLInputElement | null;
  const bulkAudioSel = document.getElementById('bulkImportDefaultAudio') as HTMLSelectElement | null;
  const bulkStatusEl = document.getElementById('bulkImportStatusBar');
  const bulkPreviewEl = document.getElementById('bulkImportPreviewList');
  const bulkSelAllBtn = document.getElementById('bulkImportSelectAllBtn');
  const bulkDeselAllBtn = document.getElementById('bulkImportDeselectAllBtn');
  const bulkCancelBtn = document.getElementById('cancelBulkImportModalBtn');
  const bulkCloseXBtn = document.getElementById('closeBulkImportModalBtn');
  const bulkConfirmBtn = document.getElementById('confirmBulkImportBtn') as HTMLButtonElement | null;

  let bulkImportState: {
    items: BulkImporterItem[];
    channelName: string;
    channelUrl: string;
    sourceType: string;
  } = { items: [], channelName: '', channelUrl: '', sourceType: '' };

  const closeBulkImportModal = () => {
    if (bulkImportModal) bulkImportModal.classList.remove('open');
  };

  const buildNormalizedUrlSet = () => {
    const set = new Set<string>();
    const lib = ctx.getDrillLibrary();
    (Array.isArray(lib) ? lib : []).forEach(d => {
      if (!d || d.deleted) return;
      const u = getDrillVideoUrl(d) || d.gifUrl || '';
      const yt = extractYouTubeMeta(u);
      if (yt && yt.id) set.add('yt:' + yt.id);
      const vm = extractVimeoMeta(u);
      if (vm && vm.id) set.add('vm:' + vm.id);
      if (u) set.add('url:' + String(u).trim().toLowerCase());
    });
    return set;
  };

  const isBulkItemAlreadyInLibrary = (item: { url?: string }, existingSet: Set<string>) => {
    const raw = String((item && item.url) || '').trim();
    const yt = extractYouTubeMeta(raw);
    if (yt && yt.id && existingSet.has('yt:' + yt.id)) return true;
    const vm = extractVimeoMeta(raw);
    if (vm && vm.id && existingSet.has('vm:' + vm.id)) return true;
    return existingSet.has('url:' + raw.toLowerCase());
  };

  const updateBulkConfirmBtnLabel = () => {
    if (!bulkConfirmBtn) return;
    const selectedCount = bulkImportState.items.filter(it => it.selected).length;
    bulkConfirmBtn.disabled = selectedCount === 0;
    bulkConfirmBtn.textContent = selectedCount > 0
      ? ('Import ' + selectedCount + ' Drill' + (selectedCount === 1 ? '' : 's'))
      : 'Import Selected Drills';
  };

  const renderBulkImportPreviewList = () => {
    if (!bulkPreviewEl) return;
    const items = bulkImportState.items || [];
    if (items.length === 0) {
      bulkPreviewEl.innerHTML = '<div style="text-align:center;padding:24px;color:#64748b;font-size:0.82rem;">No links loaded yet.</div>';
      updateBulkConfirmBtnLabel();
      return;
    }
    bulkPreviewEl.innerHTML = items.map((it, idx) => {
      const thumbHtml = it.thumbUrl
        ? '<img src="' + escapeHtml(it.thumbUrl) + '" alt="" style="width:76px;height:52px;object-fit:cover;border-radius:6px;flex-shrink:0;background:#0f172a;">'
        : '<div style="width:76px;height:52px;border-radius:6px;background:#e2e8f0;display:flex;align-items:center;justify-content:center;font-size:0.7rem;font-weight:800;color:#475569;flex-shrink:0;">LINK</div>';
      return '<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid ' + (it.alreadyInLibrary ? '#fde68a' : '#cbd5e1') + ';background:' + (it.alreadyInLibrary ? '#fffbeb' : '#f8fafc') + ';border-radius:9px;">' +
        '<input type="checkbox" class="bulk-import-item-cb" data-bidx="' + idx + '"' + (it.selected ? ' checked' : '') + ' style="width:18px;height:18px;cursor:pointer;flex-shrink:0;">' +
        thumbHtml +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;">' +
          '<input type="text" class="input bulk-import-title-input" data-bidx="' + idx + '" value="' + escapeHtml(it.title || 'Training Drill') + '" style="padding:5px 8px;font-size:0.82rem;font-weight:800;">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:0.7rem;color:#64748b;">' +
            (it.channelName ? '<span class="creator-tag-chip" style="pointer-events:none;">' + escapeHtml(it.channelName) + '</span>' : '') +
            (it.alreadyInLibrary ? '<span class="badge badge-amber">Already in Library</span>' : '') +
            '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:340px;">' + escapeHtml(it.url) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    bulkPreviewEl.querySelectorAll('.bulk-import-item-cb').forEach(el => {
      const cb = el as HTMLInputElement;
      cb.onchange = () => {
        const idx = parseInt(cb.getAttribute('data-bidx') || '-1', 10);
        if (bulkImportState.items[idx]) {
          bulkImportState.items[idx].selected = cb.checked;
          updateBulkConfirmBtnLabel();
        }
      };
    });
    bulkPreviewEl.querySelectorAll('.bulk-import-title-input').forEach(el => {
      const inp = el as HTMLInputElement;
      inp.oninput = () => {
        const idx = parseInt(inp.getAttribute('data-bidx') || '-1', 10);
        if (bulkImportState.items[idx]) {
          bulkImportState.items[idx].title = inp.value;
        }
      };
    });
    updateBulkConfirmBtnLabel();
  };

  const fetchBulkImportSource = async () => {
    if (!ctx.getIsClubAdmin()) {
      closeBulkImportModal();
      ctx.showToast('Only Club Admins can bulk import links.');
      return;
    }
    const rawUrl = (bulkUrlInp ? bulkUrlInp.value : '').trim();
    if (!rawUrl) {
      ctx.showToast('Paste a YouTube creator URL, playlist, or sheet link first.');
      if (bulkUrlInp) bulkUrlInp.focus();
      return;
    }
    const safe = sanitizeExternalHttpUrl(rawUrl);
    if (!safe) {
      ctx.showToast('Enter a valid public https:// URL.');
      return;
    }
    if (bulkFetchBtn) {
      bulkFetchBtn.disabled = true;
      bulkFetchBtn.textContent = 'Fetching...';
    }
    if (bulkStatusEl) bulkStatusEl.textContent = 'Extracting drill links from ' + safe + '...';
    if (bulkPreviewEl) bulkPreviewEl.innerHTML = '<div style="text-align:center;padding:24px;color:#64748b;font-size:0.82rem;">Scanning page for drills...</div>';

    try {
      const resp = await fetch('/api/bulk-import-links?url=' + encodeURIComponent(safe), { cache: 'no-store' });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        if (bulkStatusEl) bulkStatusEl.textContent = data.error || 'Could not extract links from that URL.';
        bulkImportState = { items: [], channelName: '', channelUrl: '', sourceType: '' };
        renderBulkImportPreviewList();
        return;
      }
      const existingSet = buildNormalizedUrlSet();
      const rawItems = Array.isArray(data.items) ? data.items : [];
      bulkImportState = {
        channelName: data.channelName || deriveChannelLabelFromUrl(data.channelUrl || safe) || '',
        channelUrl: data.channelUrl || safe,
        sourceType: data.sourceType || '',
        items: rawItems.map((it: Record<string, any>) => {
          const dup = isBulkItemAlreadyInLibrary(it, existingSet);
          return {
            title: it.title || 'Training Drill',
            url: it.url || '',
            thumbUrl: it.thumbUrl || '',
            channelName: it.channelName || data.channelName || '',
            channelUrl: it.channelUrl || data.channelUrl || safe,
            category: it.category || '',
            subCategory: it.subCategory || '',
            tags: Array.isArray(it.tags) ? it.tags : [],
            coachingPoints: it.coachingPoints || '',
            alreadyInLibrary: dup,
            selected: !dup
          };
        })
      };
      const newCount = bulkImportState.items.filter(x => !x.alreadyInLibrary).length;
      if (bulkStatusEl) {
        bulkStatusEl.textContent = 'Found ' + bulkImportState.items.length + ' link' + (bulkImportState.items.length === 1 ? '' : 's') +
          (bulkImportState.channelName ? (' from ' + bulkImportState.channelName) : '') +
          ' (' + newCount + ' new ready to import).';
      }
      renderBulkImportPreviewList();
    } catch (err: any) {
      if (bulkStatusEl) bulkStatusEl.textContent = 'Error connecting to importer: ' + ((err && err.message) || 'Unknown error');
      bulkImportState = { items: [], channelName: '', channelUrl: '', sourceType: '' };
      renderBulkImportPreviewList();
    } finally {
      if (bulkFetchBtn) {
        bulkFetchBtn.disabled = false;
        bulkFetchBtn.textContent = 'Fetch Links';
      }
    }
  };

  if (adminBulkImportBtn) {
    adminBulkImportBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) {
        ctx.showToast('Only Club Admins can bulk import drills.');
        return;
      }
      const clubTax = typeof ctx.getClubTaxonomy === 'function' ? ctx.getClubTaxonomy() : null;
      const drillLib = ctx.getDrillLibrary();
      populateTaxonomyDatalists(clubTax, drillLib, []);
      if (bulkCatSel && clubTax) {
        const prevCat = bulkCatSel.value || 'Technical';
        const cats = buildTaxonomyAuditList('categories', clubTax, drillLib, []).map(e => e.name);
        if (cats.length > 0) {
          bulkCatSel.innerHTML = cats
            .map(c => '<option value="' + escapeHtml(c) + '"' + (c === prevCat ? ' selected' : '') + '>' + escapeHtml(c) + '</option>')
            .join('');
        }
      }
      bulkImportState = { items: [], channelName: '', channelUrl: '', sourceType: '' };
      if (bulkUrlInp) bulkUrlInp.value = '';
      if (bulkStatusEl) bulkStatusEl.textContent = 'Paste a creator page, playlist, sheet, or webpage link above and click Fetch Links.';
      renderBulkImportPreviewList();
      if (bulkImportModal) bulkImportModal.classList.add('open');
      setTimeout(() => { if (bulkUrlInp) bulkUrlInp.focus(); }, 40);
    };
  }
  if (bulkFetchBtn) bulkFetchBtn.onclick = fetchBulkImportSource;
  if (bulkUrlInp) {
    bulkUrlInp.onkeydown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        fetchBulkImportSource();
      }
    };
  }
  if (bulkSelAllBtn) {
    bulkSelAllBtn.onclick = () => {
      bulkImportState.items.forEach(it => { if (!it.alreadyInLibrary) it.selected = true; });
      renderBulkImportPreviewList();
    };
  }
  if (bulkDeselAllBtn) {
    bulkDeselAllBtn.onclick = () => {
      bulkImportState.items.forEach(it => { it.selected = false; });
      renderBulkImportPreviewList();
    };
  }
  if (bulkCancelBtn) bulkCancelBtn.onclick = closeBulkImportModal;
  if (bulkCloseXBtn) bulkCloseXBtn.onclick = closeBulkImportModal;
  if (bulkConfirmBtn) {
    bulkConfirmBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return;
      const picked = bulkImportState.items.filter(it => it.selected && it.url);
      if (picked.length === 0) {
        ctx.showToast('Select at least one drill to import.');
        return;
      }
      const defCat = (bulkCatSel ? bulkCatSel.value : 'Technical') || 'Technical';
      const defSub = (bulkSubInp ? bulkSubInp.value : '').trim();
      const defTags = (bulkTagsInp ? bulkTagsInp.value : '')
        .split(/[,#]+/).map(t => t.trim()).filter(Boolean);
      const defMuted = bulkAudioSel ? bulkAudioSel.value !== 'audio' : true;
      const nowTs = Date.now();
      const drillLibrary = ctx.getDrillLibrary();
      let importedCount = 0;

      picked.slice().reverse().forEach((it, idx) => {
        const ytMeta = extractYouTubeMeta(it.url);
        const vimeoMeta = !ytMeta ? extractVimeoMeta(it.url) : null;
        const cleanUrl = ytMeta ? ytMeta.watchUrl : sanitizeExternalHttpUrl(it.url);
        if (!cleanUrl) return;
        const combinedTags = Array.from(new Set([...(Array.isArray(it.tags) ? it.tags : []), ...defTags]));
        if (combinedTags.length) ctx.rememberRecentDrillTags(combinedTags);
        const isVideo = Boolean(ytMeta || vimeoMeta || isDirectVideoFile(cleanUrl));
        drillLibrary.unshift({
          id: 'bulk_drill_' + nowTs + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
          title: String(it.title || 'Training Drill').trim() || 'Training Drill',
          category: it.category || defCat,
          subCategory: it.subCategory || defSub,
          duration: 15,
          tags: combinedTags,
          gifUrl: '',
          youtubeUrl: isVideo ? cleanUrl : '',
          videoUrl: isVideo ? cleanUrl : '',
          defaultMuted: defMuted,
          thumbUrl: it.thumbUrl || '',
          channelName: (it.channelName || bulkImportState.channelName || '').replace(/^@/, ''),
          channelUrl: sanitizeExternalHttpUrl(it.channelUrl || bulkImportState.channelUrl || ''),
          extraLinks: isVideo ? '' : cleanUrl,
          coachingPoints: it.coachingPoints || '',
          notes: '',
          isCustomAdded: true,
          customEdited: true,
          updatedAt: nowTs
        });
        importedCount++;
      });

      if (importedCount > 0) {
        if (typeof ctx.onTaxonomyEntriesUsed === 'function') {
          ctx.onTaxonomyEntriesUsed({ category: defCat, subCategory: defSub, tags: defTags });
        }
        ctx.persistCurrentTeamState();
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        ctx.updateWorkspaceBadges();
        closeBulkImportModal();
        ctx.showToast('Imported ' + importedCount + ' drill' + (importedCount === 1 ? '' : 's') + ' into Drill Library!');
      }
    };
  }
}
