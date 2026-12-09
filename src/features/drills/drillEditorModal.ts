import { DRILL_QUICK_TAG_GROUPS } from '../../shared/constants.ts';
import {
  canonicalDrillMediaId,
  deriveChannelLabelFromUrl,
  escapeHtml,
  extractVimeoMeta,
  extractYouTubeMeta,
  getDrillVideoMeta,
  getDrillVideoUrl,
  getDrillVideoVariations,
  isDirectVideoFile,
  sanitizeExternalHttpUrl
} from '../../shared/utils/index.ts';
import { fetchYouTubeChannelMeta } from './curriculumAnalytics.ts';
import { mountBulletEditor } from '../session-builder/bulletEditor.ts';

export interface DrillEditorModalContext {
  getIsClubAdmin: () => boolean;
  getCurrentUserRole?: () => string;
  getCurrentUserEmail?: () => string;
  getDrillLibrary: () => any[];
  rememberRecentDrillTags: (tagsList: string[]) => void;
  getRecentDrillTags: () => string[];
  appendDrillToCurrentSession?: (d: Record<string, any>, opts?: Record<string, any>) => boolean;
  switchTab?: (tabKey: string) => void;
  markHeadCoachDrillWritePending?: () => void;
  persistCurrentTeamState: (opts?: any) => void;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  updateWorkspaceBadges: () => void;
  showToast: (msg: string) => void;
}

export function loadRecentDrillTagsMemory(): string[] {
  try {
    const storedRecentTags = JSON.parse(localStorage.getItem('afc_recent_drill_tags') || '[]');
    if (Array.isArray(storedRecentTags)) return storedRecentTags;
  } catch (e) {}
  return [];
}

export function appendRecentDrillTagsMemory(current: string[], tagsList: string[]): string[] {
  if (!Array.isArray(tagsList) || tagsList.length === 0) return current;
  const merged = [...current];
  tagsList.forEach(tag => {
    const clean = String(tag || '').trim().replace(/^#/, '');
    if (!clean) return;
    const existingIdx = merged.findIndex(t => t.toLowerCase() === clean.toLowerCase());
    if (existingIdx >= 0) merged.splice(existingIdx, 1);
    merged.unshift(clean);
  });
  const next = merged.slice(0, 10);
  try {
    localStorage.setItem('afc_recent_drill_tags', JSON.stringify(next));
  } catch (e) {}
  return next;
}

export function openDrillVideoInModalController(
  item: any,
  options: any,
  openVideoItemInModal: (vidItem: any, opts?: any) => void
): void {
  if (!item) return;
  const variations = getDrillVideoVariations(item);
  const vUrl = getDrillVideoUrl(item);
  if (variations.length === 0 && !vUrl) return;
  const reqIdx = typeof options?.variationIndex === 'number' ? options.variationIndex : 0;
  const safeIdx = variations.length > 0 ? Math.max(0, Math.min(reqIdx, variations.length - 1)) : 0;
  const chosen = variations[safeIdx];
  openVideoItemInModal({
    title: item.title || 'Drill Video',
    category: item.category || 'Technical',
    subCategory: item.subCategory || '',
    tags: Array.isArray(item.tags) ? item.tags : [],
    url: chosen ? chosen.url : vUrl,
    channelName: (chosen && chosen.channelName) || item.channelName || '',
    channelUrl: (chosen && chosen.channelUrl) || item.channelUrl || '',
    defaultMuted: chosen && typeof chosen.defaultMuted === 'boolean' ? chosen.defaultMuted : item.defaultMuted,
    videoVariations: variations
  }, { ...(options || {}), variationIndex: safeIdx });
}

export interface CreatorDrillsPageContext {
  setCreatorFilter: (filter: { name: string; url: string }) => void;
  setDrillVisibleLimit: (limit: number) => void;
  teardownActiveVimeoPlayer: () => void;
  closeInBuilderDrillDrawer: () => void;
  switchTab: (tabKey: string) => void;
}

export function openCreatorDrillsPageController(
  creatorName: string,
  creatorUrl: string,
  ctx: CreatorDrillsPageContext
): void {
  const cleanName = String(creatorName || '').trim();
  const safeUrl = sanitizeExternalHttpUrl(creatorUrl || '');
  const displayLabel = cleanName || deriveChannelLabelFromUrl(safeUrl) || 'Creator';
  ctx.setCreatorFilter({ name: displayLabel, url: safeUrl });

  ctx.teardownActiveVimeoPlayer();
  const vidModal = document.getElementById('embeddedVideoModal');
  const vidStage = document.getElementById('embeddedVideoStage');
  if (vidStage) vidStage.innerHTML = '';
  if (vidModal) vidModal.classList.remove('open');
  const diagModal = document.getElementById('enlargedDiagramModal');
  if (diagModal) diagModal.classList.remove('open');
  ctx.closeInBuilderDrillDrawer();

  const searchEl = document.getElementById('drillSearchInput') as HTMLInputElement | null;
  const catEl = document.getElementById('drillCategoryFilter') as HTMLSelectElement | null;
  const subCatEl = document.getElementById('drillSubCategoryFilter') as HTMLSelectElement | null;
  const tagEl = document.getElementById('drillTagFilter') as HTMLSelectElement | null;
  ctx.setDrillVisibleLimit(24);
  if (searchEl) searchEl.value = '';
  if (catEl) catEl.value = 'ALL';
  if (subCatEl) subCatEl.value = 'ALL';
  if (tagEl) tagEl.value = 'ALL';

  ctx.switchTab('drills');
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

export interface DrillVariationDraftRow {
  label: string;
  url: string;
}

export interface DrillEditorState {
  activeEditingDrillItem: any | null;
  activeDrillModalMode: 'edit' | 'create';
  pendingDeleteDrillConfirm: boolean;
  variationRows: DrillVariationDraftRow[];
}

export function createDrillEditorController(ctx: DrillEditorModalContext) {
  const state: DrillEditorState = {
    activeEditingDrillItem: null,
    activeDrillModalMode: 'edit',
    pendingDeleteDrillConfirm: false,
    variationRows: []
  };

  function renderVariationRows(): void {
    const listEl = document.getElementById('modalDrillVideoVariationsList');
    if (!listEl) return;
    if (state.variationRows.length === 0) {
      listEl.innerHTML =
        '<div style="font-size:0.71rem;color:#64748b;padding:4px 2px;">No extra variations attached yet. Click <strong>+ Add Video Variation</strong> above to add more angles or progressions.</div>';
      return;
    }
    listEl.innerHTML = state.variationRows
      .map((row, rIdx) => {
        const cleanUrl = (row.url || '').trim();
        const isValid = !cleanUrl || Boolean(extractYouTubeMeta(cleanUrl) || extractVimeoMeta(cleanUrl) || isDirectVideoFile(cleanUrl));
        return (
          '<div class="drill-variation-editor-row" data-var-row-idx="' + rIdx + '" style="background:#ffffff;border:1px solid ' + (isValid ? '#cbd5e1' : '#f59e0b') + ';border-radius:8px;padding:7px 8px;display:grid;grid-template-columns:155px 1fr auto;gap:6px;align-items:center;">' +
            '<input type="text" class="input drill-var-label-input" data-var-row-idx="' + rIdx + '" value="' + escapeHtml(row.label) + '" placeholder="Variation ' + (rIdx + 2) + ' label" style="font-size:0.78rem;padding:6px 8px;">' +
            '<input type="url" class="input drill-var-url-input" data-var-row-idx="' + rIdx + '" value="' + escapeHtml(row.url) + '" placeholder="https://youtube.com/watch?v=... or https://vimeo.com/..." style="font-size:0.78rem;padding:6px 8px;">' +
            '<button type="button" class="btn btn-outline btn-sm remove-drill-var-btn" data-var-row-idx="' + rIdx + '" title="Remove variation" style="color:#dc2626;border-color:#fecaca;padding:5px 8px;font-weight:900;">&times;</button>' +
          '</div>'
        );
      })
      .join('');

    listEl.querySelectorAll('.drill-var-label-input').forEach(node => {
      const inp = node as HTMLInputElement;
      const idx = parseInt(inp.getAttribute('data-var-row-idx') || '-1', 10);
      inp.oninput = () => {
        if (state.variationRows[idx]) state.variationRows[idx].label = inp.value;
      };
    });
    listEl.querySelectorAll('.drill-var-url-input').forEach(node => {
      const inp = node as HTMLInputElement;
      const idx = parseInt(inp.getAttribute('data-var-row-idx') || '-1', 10);
      inp.oninput = () => {
        if (state.variationRows[idx]) state.variationRows[idx].url = inp.value;
        const rowWrap = inp.closest('.drill-variation-editor-row') as HTMLElement | null;
        if (rowWrap) {
          const val = inp.value.trim();
          const ok = !val || Boolean(extractYouTubeMeta(val) || extractVimeoMeta(val) || isDirectVideoFile(val));
          rowWrap.style.borderColor = ok ? '#cbd5e1' : '#f59e0b';
        }
      };
    });
    listEl.querySelectorAll('.remove-drill-var-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-var-row-idx') || '-1', 10);
        if (idx >= 0) {
          state.variationRows.splice(idx, 1);
          renderVariationRows();
        }
      };
    });
  }

  function closeDrillEditor(): void {
    state.activeEditingDrillItem = null;
    state.activeDrillModalMode = 'edit';
    state.pendingDeleteDrillConfirm = false;
    const drillEditModal = document.getElementById('drillEditModal');
    if (drillEditModal) drillEditModal.classList.remove('open');
  }

  function canModifyDrillItem(drillItem: any): boolean {
    if (ctx.getIsClubAdmin()) return true;
    const role = typeof ctx.getCurrentUserRole === 'function' ? ctx.getCurrentUserRole() : '';
    if (role !== 'Head Coach') return false;
    if (!drillItem) return true;
    const drillIdStr = String(drillItem.id || '');
    const isFolderSyncedDrill = drillIdStr.startsWith('local_drill_') || drillIdStr.startsWith('gd_drill_');
    const myEmail = typeof ctx.getCurrentUserEmail === 'function' ? String(ctx.getCurrentUserEmail() || '').trim().toLowerCase() : '';
    return Boolean(
      isFolderSyncedDrill ||
      (drillItem.isCustomAdded &&
        myEmail &&
        String(drillItem.createdByEmail || '').trim().toLowerCase() === myEmail)
    );
  }

  function openAdminDrillMetadataModal(drillItem: any = null): void {
    if (!canModifyDrillItem(drillItem)) return;
    const modal = document.getElementById('drillEditModal');
    const modalBadgeEl = document.getElementById('drillEditModalBadge');
    const modalTitleEl = document.getElementById('drillEditModalTitle');
    const modalSubEl = document.getElementById('drillEditModalSubtitle');
    const titleInput = document.getElementById('modalDrillTitleInput') as HTMLInputElement | null;
    const catInput = document.getElementById('modalDrillCategoryInput') as HTMLSelectElement | null;
    const subCatInput = document.getElementById('modalDrillSubCategoryInput') as HTMLInputElement | null;
    const durInput = document.getElementById('modalDrillDurationInput') as HTMLInputElement | null;
    const ytInput = document.getElementById('modalDrillYoutubeUrlInput') as HTMLInputElement | null;
    const ytHint = document.getElementById('modalDrillYoutubePreviewHint');
    const chNameInput = document.getElementById('modalDrillChannelNameInput') as HTMLInputElement | null;
    const chUrlInput = document.getElementById('modalDrillChannelUrlInput') as HTMLInputElement | null;
    const audioSelect = document.getElementById('modalDrillDefaultAudioSelect') as HTMLSelectElement | null;
    const tagsInput = document.getElementById('modalDrillTagsInput') as HTMLInputElement | null;
    const pointsInput = document.getElementById('modalDrillPointsInput') as HTMLTextAreaElement | null;
    const pointsMount = document.getElementById('modalDrillPointsBulletMount');
    const notesInput = document.getElementById('modalDrillNotesInput') as HTMLTextAreaElement | null;
    const notesMount = document.getElementById('modalDrillNotesBulletMount');
    const recentSection = document.getElementById('modalDrillRecentTagsSection');
    const recentWrap = document.getElementById('modalDrillRecentTagsWrap');
    const quickWrap = document.getElementById('modalDrillQuickTagsWrap');
    const saveBtn = document.getElementById('saveDrillEditModalBtn');
    const saveAndAddSessionBtn = document.getElementById('saveDrillAndAddToSessionBtn');
    const deleteBtn = document.getElementById('deleteDrillModalBtn');
    if (!modal || !titleInput || !tagsInput) return;

    const isCreateMode = !drillItem;
    const isAdmin = ctx.getIsClubAdmin();
    state.activeDrillModalMode = isCreateMode ? 'create' : 'edit';
    state.activeEditingDrillItem = drillItem || null;
    state.pendingDeleteDrillConfirm = false;

    if (modalBadgeEl) {
      modalBadgeEl.textContent = isAdmin ? 'Admin Drill Editor' : 'Head Coach Drill Builder';
    }
    if (modalTitleEl) modalTitleEl.textContent = isCreateMode ? 'Add New Drill / Video' : 'Edit Drill, Tags & Links';
    if (modalSubEl) {
      modalSubEl.textContent = isCreateMode
        ? 'Create a new drill with #tags, a YouTube or Vimeo clip, and coaching bullets — save to the library or add straight to your session plan.'
        : 'Update #tags, video clip (YouTube or Vimeo), creator tag, and coaching points. Syncs across all coaches\' devices.';
    }
    if (saveBtn) saveBtn.textContent = isCreateMode ? 'Add Drill to Library' : 'Save Drill Changes';
    if (saveAndAddSessionBtn) {
      saveAndAddSessionBtn.style.display =
        isCreateMode && typeof ctx.appendDrillToCurrentSession === 'function' ? 'inline-flex' : 'none';
    }
    if (deleteBtn) {
      const drillIdStr = String((drillItem && drillItem.id) || '');
      const isDeletable = Boolean(
        !isCreateMode &&
        drillItem &&
        (drillItem.isCustomAdded ||
          drillItem.isMigratedTechnicalVideo ||
          drillIdStr.startsWith('local_drill_') ||
          drillIdStr.startsWith('gd_drill_'))
      );
      deleteBtn.style.display = isDeletable ? 'inline-flex' : 'none';
      deleteBtn.textContent = 'Delete Drill';
    }

    const d = drillItem || {};
    titleInput.value = d.title || '';
    if (catInput) catInput.value = d.category || 'Technical';
    if (subCatInput) subCatInput.value = d.subCategory || '';
    if (durInput) durInput.value = String(d.duration || 15);
    const primaryUrl = String(d.videoUrl || d.youtubeUrl || d.vimeoUrl || '').trim() || getDrillVideoUrl(d) || '';
    if (ytInput) ytInput.value = primaryUrl;
    if (chNameInput) chNameInput.value = d.channelName || '';
    if (chUrlInput) chUrlInput.value = d.channelUrl || '';
    if (audioSelect) audioSelect.value = d.defaultMuted === false ? 'audio' : 'muted';
    tagsInput.value = Array.isArray(d.tags) ? d.tags.join(', ') : '';
    if (pointsInput) pointsInput.value = d.coachingPoints || '';
    if (notesInput) notesInput.value = d.notes || '';

    const primaryCanon = primaryUrl ? canonicalDrillMediaId(primaryUrl) : '';
    const existingVariations = Array.isArray(d.videoVariations) ? d.videoVariations : [];
    state.variationRows = existingVariations
      .map((v: any, vIdx: number) => ({
        label: String((v && (v.label || v.title)) || ('Variation ' + (vIdx + 2))).trim(),
        url: String((v && (typeof v === 'string' ? v : v.url || v.videoUrl || v.youtubeUrl)) || '').trim()
      }))
      .filter((v: DrillVariationDraftRow) => v.url && canonicalDrillMediaId(v.url) !== primaryCanon);
    renderVariationRows();

    const addVarBtn = document.getElementById('addDrillVideoVariationBtn');
    if (addVarBtn) {
      addVarBtn.onclick = () => {
        state.variationRows.push({
          label: 'Variation ' + (state.variationRows.length + 2),
          url: ''
        });
        renderVariationRows();
        const listEl = document.getElementById('modalDrillVideoVariationsList');
        const inputs = listEl ? listEl.querySelectorAll('.drill-var-url-input') : null;
        const lastInp = inputs && inputs.length > 0 ? (inputs[inputs.length - 1] as HTMLInputElement) : null;
        if (lastInp) lastInp.focus();
      };
    }

    if (pointsMount && pointsInput) {
      mountBulletEditor(pointsMount, pointsInput.value, {
        placeholderMain: 'Main coaching point (e.g. Check shoulder before receiving)...',
        placeholderSub: 'Subpoint detail...',
        onChange: (val: string) => { pointsInput.value = val; }
      });
    }
    if (notesMount && notesInput) {
      mountBulletEditor(notesMount, notesInput.value, {
        placeholderMain: 'Grid size, cones/poles, rotation, or setup rule...',
        placeholderSub: 'Progression or constraint detail...',
        onChange: (val: string) => { notesInput.value = val; }
      });
    }

    let lastLookedUpVidKey = '';
    const initialVidMeta = getDrillVideoMeta(d);
    if (initialVidMeta) lastLookedUpVidKey = initialVidMeta.kind + ':' + initialVidMeta.id;
    let ytLookupTimer: ReturnType<typeof setTimeout> | null = null;

    const lookupAndFillVideoChannel = async (rawVal: string, forceLookup = false) => {
      const ytMeta = extractYouTubeMeta(rawVal);
      const vimeoMeta = !ytMeta ? extractVimeoMeta(rawVal) : null;
      if (!ytMeta && !vimeoMeta) return;
      const vidKey = ytMeta ? ('youtube:' + ytMeta.id) : ('vimeo:' + vimeoMeta!.id);
      if (!forceLookup && vidKey === lastLookedUpVidKey && chNameInput?.value.trim() && chUrlInput?.value.trim()) {
        return;
      }
      const prevKey = lastLookedUpVidKey;
      lastLookedUpVidKey = vidKey;
      if (ytHint) {
        ytHint.style.color = '#1e4e8c';
        ytHint.textContent = ytMeta
          ? ('✓ Valid YouTube clip (' + ytMeta.id + ') — looking up creator & channel link...')
          : ('✓ Valid Vimeo clip (' + vimeoMeta!.id + ') — looking up creator info...');
      }
      let fetched: { title?: string; authorName?: string; authorUrl?: string } | null = null;
      if (ytMeta) {
        fetched = await fetchYouTubeChannelMeta(ytMeta.watchUrl);
        if (!ytInput || extractYouTubeMeta(ytInput.value.trim())?.id !== ytMeta.id) return;
      } else if (vimeoMeta) {
        try {
          const resp = await fetch('https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(rawVal));
          if (resp.ok) {
            const j = await resp.json();
            fetched = {
              title: String(j.title || '').trim(),
              authorName: String(j.author_name || '').trim(),
              authorUrl: sanitizeExternalHttpUrl(j.author_url || '')
            };
          }
        } catch (e) {}
        if (!ytInput || extractVimeoMeta(ytInput.value.trim())?.id !== vimeoMeta.id) return;
      }
      if (fetched && (fetched.authorName || fetched.authorUrl)) {
        const changedVideo = prevKey !== vidKey;
        if (chNameInput && (changedVideo || !chNameInput.value.trim())) {
          chNameInput.value = fetched.authorName || '';
        }
        if (chUrlInput && (changedVideo || !chUrlInput.value.trim())) {
          chUrlInput.value = fetched.authorUrl || '';
        }
        if (isCreateMode && !titleInput.value.trim() && fetched.title) {
          titleInput.value = fetched.title;
        }
        if (ytHint) {
          ytHint.style.color = '#047857';
          ytHint.textContent = '✓ Video clip detected — auto-filled creator "' + (fetched.authorName || 'Channel') + '" & channel URL.';
        }
      } else if (ytHint) {
        ytHint.style.color = '#047857';
        ytHint.textContent = '✓ Valid video clip detected — clicking will open the full-size player.';
      }
    };

    const updateYoutubeHint = () => {
      if (!ytHint || !ytInput) return;
      const val = ytInput.value.trim();
      if (!val) {
        lastLookedUpVidKey = '';
        ytHint.style.color = '#64748b';
        ytHint.textContent = 'Paste a YouTube or Vimeo link to open playback in the full-size video player.';
        return;
      }
      const ytMeta = extractYouTubeMeta(val);
      const vimeoMeta = !ytMeta ? extractVimeoMeta(val) : null;
      if (ytMeta || vimeoMeta) {
        ytHint.style.color = '#047857';
        ytHint.textContent = '✓ Valid ' + (ytMeta ? 'YouTube' : 'Vimeo') + ' clip detected — loading creator details...';
        if (ytLookupTimer) clearTimeout(ytLookupTimer);
        ytLookupTimer = setTimeout(() => { lookupAndFillVideoChannel(val, true); }, 180);
      } else {
        ytHint.style.color = '#b45309';
        ytHint.textContent = 'Use a valid youtube.com, youtu.be, or vimeo.com video URL.';
      }
    };
    if (ytInput) {
      ytInput.oninput = updateYoutubeHint;
      ytInput.onpaste = () => {
        setTimeout(() => lookupAndFillVideoChannel(ytInput.value.trim(), true), 20);
      };
      if (ytInput.value.trim()) {
        const hasValidVid = extractYouTubeMeta(ytInput.value.trim()) || extractVimeoMeta(ytInput.value.trim());
        if (hasValidVid && (!chNameInput?.value.trim() || !chUrlInput?.value.trim())) {
          lookupAndFillVideoChannel(ytInput.value.trim(), true);
        } else if (hasValidVid && ytHint) {
          ytHint.style.color = '#047857';
          ytHint.textContent = '✓ Valid video clip attached — clicking opens the full-size video player.';
        }
      } else {
        updateYoutubeHint();
      }
    }
    if (chUrlInput && chNameInput) {
      chUrlInput.onblur = () => {
        if (!chNameInput.value.trim() && chUrlInput.value.trim()) {
          const derived = deriveChannelLabelFromUrl(chUrlInput.value.trim()).replace(/^@/, '');
          if (derived) chNameInput.value = derived;
        }
      };
    }

    const toggleTagInInput = (tagName: string) => {
      const parts = tagsInput.value.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean);
      const idx = parts.findIndex(t => t.toLowerCase() === tagName.toLowerCase());
      if (idx >= 0) {
        parts.splice(idx, 1);
      } else {
        parts.push(tagName);
      }
      tagsInput.value = parts.join(', ');
      renderQuickTagChips();
    };

    const renderQuickTagChips = () => {
      const currentTagsLower = new Set(
        tagsInput.value.split(',').map(t => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean)
      );

      const recentTags = ctx.getRecentDrillTags();
      if (recentSection && recentWrap) {
        if (recentTags.length > 0) {
          recentSection.style.display = 'block';
          recentWrap.innerHTML = recentTags.map(tagLabel => {
            const isActive = currentTagsLower.has(tagLabel.toLowerCase());
            return '<button type="button" class="quick-tag-btn recent-tag-chip' + (isActive ? ' active' : '') + '" data-tag="' + escapeHtml(tagLabel) + '">' +
              (isActive ? '&#10003; #' : '+ #') + escapeHtml(tagLabel) +
            '</button>';
          }).join('');
          recentWrap.querySelectorAll('.quick-tag-btn').forEach(chipBtn => {
            (chipBtn as HTMLElement).onclick = () => toggleTagInInput(chipBtn.getAttribute('data-tag') || '');
          });
        } else {
          recentSection.style.display = 'none';
        }
      }

      if (!quickWrap) return;
      const existingItemTags: unknown[] = Array.isArray(d.tags) ? d.tags : [];
      const knownLower = new Set<string>(
        DRILL_QUICK_TAG_GROUPS.flatMap(g => g.tags).map(t => t.toLowerCase())
      );
      const extraTags: string[] = Array.from(
        new Set<string>(
          existingItemTags
            .map((t: unknown) => String(t || '').trim())
            .filter((t: string) => Boolean(t) && !knownLower.has(t.toLowerCase()))
        )
      );
      const groupsToRender = extraTags.length
        ? [...DRILL_QUICK_TAG_GROUPS, { group: 'Custom', tags: extraTags }]
        : DRILL_QUICK_TAG_GROUPS;

      quickWrap.innerHTML = groupsToRender
        .map(g => {
          const chipsHtml = g.tags
            .map(tagLabel => {
              const isActive = currentTagsLower.has(tagLabel.toLowerCase());
              return (
                '<button type="button" class="quick-tag-btn' +
                (isActive ? ' active' : '') +
                '" data-tag="' +
                escapeHtml(tagLabel) +
                '">' +
                (isActive ? '&#10003; #' : '+ #') +
                escapeHtml(tagLabel) +
                '</button>'
              );
            })
            .join('');
          return (
            '<div class="drill-quick-tag-group">' +
              '<div class="drill-quick-tag-group-title">' + escapeHtml(g.group) + '</div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:5px;">' + chipsHtml + '</div>' +
            '</div>'
          );
        })
        .join('');

      quickWrap.querySelectorAll('.quick-tag-btn').forEach(chipBtn => {
        (chipBtn as HTMLElement).onclick = () => toggleTagInInput(chipBtn.getAttribute('data-tag') || '');
      });
    };

    tagsInput.oninput = renderQuickTagChips;
    renderQuickTagChips();
    modal.classList.add('open');
    setTimeout(() => titleInput.focus(), 40);
  }

  function bindDrillEditModalEvents(): void {
    const closeDrillEditBtn = document.getElementById('closeDrillEditModalBtn');
    const cancelDrillEditBtn = document.getElementById('cancelDrillEditModalBtn');
    const saveDrillEditBtn = document.getElementById('saveDrillEditModalBtn');
    const saveDrillAndAddSessionBtn = document.getElementById('saveDrillAndAddToSessionBtn');
    const deleteDrillBtn = document.getElementById('deleteDrillModalBtn');

    if (closeDrillEditBtn) closeDrillEditBtn.onclick = closeDrillEditor;
    if (cancelDrillEditBtn) cancelDrillEditBtn.onclick = closeDrillEditor;
    if (deleteDrillBtn) {
      deleteDrillBtn.onclick = () => {
        if (!state.activeEditingDrillItem || !canModifyDrillItem(state.activeEditingDrillItem)) return;
        if (!state.pendingDeleteDrillConfirm) {
          state.pendingDeleteDrillConfirm = true;
          deleteDrillBtn.textContent = 'Confirm Delete?';
          return;
        }
        const deletedTitle = state.activeEditingDrillItem.title || 'Drill';
        state.activeEditingDrillItem.deleted = true;
        state.activeEditingDrillItem.updatedAt = Date.now();
        if (!ctx.getIsClubAdmin() && typeof ctx.markHeadCoachDrillWritePending === 'function') {
          ctx.markHeadCoachDrillWritePending();
        }
        closeDrillEditor();
        ctx.persistCurrentTeamState({ immediate: true });
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        ctx.updateWorkspaceBadges();
        ctx.showToast('Deleted "' + deletedTitle + '" from Drill Library.');
      };
    }

    const handleSaveDrillClick = (alsoAddToSession: boolean) => {
      const isCreateMode = state.activeDrillModalMode === 'create' || !state.activeEditingDrillItem;
      if (!canModifyDrillItem(isCreateMode ? null : state.activeEditingDrillItem)) return;
      const titleEl = document.getElementById('modalDrillTitleInput') as HTMLInputElement | null;
      const catEl = document.getElementById('modalDrillCategoryInput') as HTMLSelectElement | null;
      const subCatEl = document.getElementById('modalDrillSubCategoryInput') as HTMLInputElement | null;
      const durEl = document.getElementById('modalDrillDurationInput') as HTMLInputElement | null;
      const ytEl = document.getElementById('modalDrillYoutubeUrlInput') as HTMLInputElement | null;
      const chNameEl = document.getElementById('modalDrillChannelNameInput') as HTMLInputElement | null;
      const chUrlEl = document.getElementById('modalDrillChannelUrlInput') as HTMLInputElement | null;
      const tagsEl = document.getElementById('modalDrillTagsInput') as HTMLInputElement | null;
      const pointsEl = document.getElementById('modalDrillPointsInput') as HTMLTextAreaElement | null;
      const notesEl = document.getElementById('modalDrillNotesInput') as HTMLTextAreaElement | null;
      const audioSel = document.getElementById('modalDrillDefaultAudioSelect') as HTMLSelectElement | null;
      const nextDefaultMuted = audioSel ? audioSel.value !== 'audio' : true;

      const newTitle = (titleEl?.value || '').trim();
      const newCat = (catEl?.value || '').trim() || 'Technical';
      const newSubCat = (subCatEl?.value || '').trim();
      const newDur = parseInt(durEl?.value || '15', 10);
      const rawYtUrl = (ytEl?.value || '').trim();
      const rawChannelName = (chNameEl?.value || '').trim();
      const rawChannelUrl = (chUrlEl?.value || '').trim();
      const rawTags = tagsEl?.value || '';
      const newPoints = pointsEl?.value || '';
      const newNotes = notesEl?.value || '';
      const preservedGifUrl = (!isCreateMode && state.activeEditingDrillItem && state.activeEditingDrillItem.gifUrl) ? state.activeEditingDrillItem.gifUrl : '';
      const preservedExtraLinks = (!isCreateMode && state.activeEditingDrillItem && state.activeEditingDrillItem.extraLinks) ? state.activeEditingDrillItem.extraLinks : '';

      if (!newTitle) {
        ctx.showToast('Please enter a drill title.');
        titleEl?.focus();
        return;
      }
      const ytMetaVal = rawYtUrl ? extractYouTubeMeta(rawYtUrl) : null;
      const vimeoMetaVal = (rawYtUrl && !ytMetaVal) ? extractVimeoMeta(rawYtUrl) : null;
      if (rawYtUrl && !ytMetaVal && !vimeoMetaVal) {
        ctx.showToast('Enter a valid YouTube or Vimeo video URL.');
        ytEl?.focus();
        return;
      }
      const safeChannelUrl = rawChannelUrl ? sanitizeExternalHttpUrl(rawChannelUrl) : '';
      if (rawChannelUrl && !safeChannelUrl) {
        ctx.showToast('Enter a valid channel web URL (e.g. https://www.youtube.com/@JonerFootball).');
        chUrlEl?.focus();
        return;
      }

      const parsedTags = Array.from(new Set(
        rawTags.split(/[,#]+/).map(t => t.trim()).filter(Boolean)
      ));
      ctx.rememberRecentDrillTags(parsedTags);

      const resolvedChannelName = rawChannelName || (safeChannelUrl ? deriveChannelLabelFromUrl(safeChannelUrl).replace(/^@/, '') : '');
      const cleanDuration = (!isNaN(newDur) && newDur > 0) ? newDur : 15;
      const parsedVariations: Array<{ id: string; label: string; url: string }> = [];
      const seenVarUrls = new Set<string>();
      let savedVideoUrl = ytMetaVal
        ? ytMetaVal.watchUrl
        : vimeoMetaVal
          ? sanitizeExternalHttpUrl(rawYtUrl)
          : isDirectVideoFile(rawYtUrl)
            ? sanitizeExternalHttpUrl(rawYtUrl)
            : '';
      if (savedVideoUrl) seenVarUrls.add(canonicalDrillMediaId(savedVideoUrl));

      for (let rIdx = 0; rIdx < state.variationRows.length; rIdx++) {
        const row = state.variationRows[rIdx];
        const vUrl = (row.url || '').trim();
        if (!vUrl) continue;
        const vYt = extractYouTubeMeta(vUrl);
        const vVim = !vYt ? extractVimeoMeta(vUrl) : null;
        const vFile = !vYt && !vVim ? isDirectVideoFile(vUrl) : false;
        if (!vYt && !vVim && !vFile) {
          ctx.showToast('Variation ' + (rIdx + 2) + ' needs a valid YouTube, Vimeo, or video URL.');
          const badInp = document.querySelector('.drill-var-url-input[data-var-row-idx="' + rIdx + '"]') as HTMLInputElement | null;
          badInp?.focus();
          return;
        }
        const normalizedVarUrl = vYt ? vYt.watchUrl : sanitizeExternalHttpUrl(vUrl);
        const canonKey = canonicalDrillMediaId(normalizedVarUrl);
        if (!normalizedVarUrl || seenVarUrls.has(canonKey)) continue;
        seenVarUrls.add(canonKey);
        const cleanLabel = (row.label || '').trim() || ('Variation ' + (parsedVariations.length + 2));
        if (!savedVideoUrl) {
          savedVideoUrl = normalizedVarUrl;
        } else {
          parsedVariations.push({
            id: 'var_' + Date.now() + '_' + rIdx,
            label: cleanLabel,
            url: normalizedVarUrl
          });
        }
      }

      if (!ctx.getIsClubAdmin() && typeof ctx.markHeadCoachDrillWritePending === 'function') {
        ctx.markHeadCoachDrillWritePending();
      }

      if (isCreateMode) {
        const creatorEmail = typeof ctx.getCurrentUserEmail === 'function' ? String(ctx.getCurrentUserEmail() || '').trim().toLowerCase() : '';
        const createdDrill = {
          id: 'custom_drill_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          title: newTitle,
          category: newCat,
          subCategory: newSubCat,
          duration: cleanDuration,
          tags: parsedTags,
          gifUrl: '',
          youtubeUrl: savedVideoUrl,
          videoUrl: savedVideoUrl,
          defaultMuted: nextDefaultMuted,
          videoVariations: parsedVariations,
          channelName: resolvedChannelName,
          channelUrl: safeChannelUrl,
          extraLinks: '',
          coachingPoints: newPoints,
          notes: newNotes,
          isCustomAdded: true,
          customEdited: true,
          createdByEmail: creatorEmail,
          updatedAt: Date.now()
        };
        ctx.getDrillLibrary().unshift(createdDrill);
        closeDrillEditor();
        ctx.persistCurrentTeamState({ immediate: true });
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        ctx.updateWorkspaceBadges();
        if (alsoAddToSession && typeof ctx.appendDrillToCurrentSession === 'function') {
          const added = ctx.appendDrillToCurrentSession(createdDrill);
          if (added && typeof ctx.switchTab === 'function') {
            ctx.switchTab('builder');
          }
          ctx.showToast(
            added
              ? 'Added "' + createdDrill.title + '" to Drill Library and Session Plan!'
              : 'Added "' + createdDrill.title + '" to Drill Library!'
          );
        } else {
          ctx.showToast('Added "' + createdDrill.title + '" to Drill Library!');
        }
      } else {
        state.activeEditingDrillItem.title = newTitle;
        state.activeEditingDrillItem.category = newCat;
        state.activeEditingDrillItem.subCategory = newSubCat;
        state.activeEditingDrillItem.duration = cleanDuration;
        state.activeEditingDrillItem.gifUrl = preservedGifUrl;
        state.activeEditingDrillItem.youtubeUrl = savedVideoUrl;
        state.activeEditingDrillItem.videoUrl = savedVideoUrl;
        state.activeEditingDrillItem.defaultMuted = nextDefaultMuted;
        state.activeEditingDrillItem.videoVariations = parsedVariations;
        state.activeEditingDrillItem.channelName = resolvedChannelName;
        state.activeEditingDrillItem.channelUrl = safeChannelUrl;
        state.activeEditingDrillItem.extraLinks = preservedExtraLinks;
        state.activeEditingDrillItem.tags = parsedTags;
        state.activeEditingDrillItem.coachingPoints = newPoints;
        state.activeEditingDrillItem.notes = newNotes;
        state.activeEditingDrillItem.customEdited = true;
        state.activeEditingDrillItem.updatedAt = Date.now();

        closeDrillEditor();
        ctx.persistCurrentTeamState({ immediate: true });
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        ctx.updateWorkspaceBadges();
        ctx.showToast('Saved drill info, variations & links!');
      }
    };

    if (saveDrillEditBtn) {
      saveDrillEditBtn.onclick = () => handleSaveDrillClick(false);
    }
    if (saveDrillAndAddSessionBtn) {
      saveDrillAndAddSessionBtn.onclick = () => handleSaveDrillClick(true);
    }
  }

  return {
    openAdminDrillMetadataModal,
    closeDrillEditor,
    bindDrillEditModalEvents
  };
}
