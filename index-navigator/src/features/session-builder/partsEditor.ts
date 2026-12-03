import type { SessionPart, SessionRecord } from '../../shared/contracts.ts';
import { getDrillVideoMeta, resolveDrillMediaUrl } from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import {
  hydrateVimeoThumbCards,
  renderDrillCreatorTagHtml,
  renderDrillExtraLinksHtml,
  renderDrillVariationChipsHtml,
  renderDrillVideoThumbHtml
} from '../drills/curriculumAnalytics.ts';
import { mountBulletEditor, renderBulletListHtml } from './bulletEditor.ts';
import type { ScrimmageBoardContext } from './scrimmageBoard.ts';
import { bindScrimmageBoardEvents, renderScrimmagePanelHtml } from './scrimmageBoard.ts';
import type { TeamTalkContext } from './teamTalkPanel.ts';
import {
  bindTeamTalkPanelEvents,
  getActiveRosterGoalsSummary,
  getSessionWatchedFilmPool,
  renderTeamTalkBodyHtml
} from './teamTalkPanel.ts';
import { getSessionPartTypeDisplayLabel, isTeamTalkPart } from './templates.ts';

export interface SessionPartsEditorContext extends TeamTalkContext, ScrimmageBoardContext {
  isSessionReadOnlyView: boolean;
  currentEditingSessionId: string | null;
  savedSessions: SessionRecord[];
  getDraggedPartIdx: () => number | null;
  setDraggedPartIdx: (idx: number | null) => void;
  renderSessionGameNotesBanner: () => void;
  openInBuilderDrillDrawer: (opts: { targetPartIdx: number; presetCategory: string }) => void;
  openDrillVideoInModal: (part: Record<string, any>, opts?: Record<string, any>) => void;
  openEnlargedDiagramModal: (part: Record<string, any>) => void;
}

export function reorderSessionPartsTask(
  fromIdx: number | null | undefined,
  toIdx: number | null | undefined,
  insertAfter: boolean,
  ctx: Pick<SessionPartsEditorContext, 'getCurrentSessionParts' | 'markSessionDirty' | 'renderSessionParts' | 'showToast'>
): void {
  const parts = ctx.getCurrentSessionParts();
  if (fromIdx === null || fromIdx === undefined || isNaN(fromIdx)) return;
  if (toIdx === null || toIdx === undefined || isNaN(toIdx)) return;
  if (fromIdx < 0 || fromIdx >= parts.length) return;
  let targetIdx = insertAfter ? toIdx + 1 : toIdx;
  if (fromIdx < targetIdx) targetIdx -= 1;
  if (targetIdx === fromIdx || targetIdx < 0 || targetIdx >= parts.length) return;
  const [movedPart] = parts.splice(fromIdx, 1);
  parts.splice(targetIdx, 0, movedPart);
  ctx.markSessionDirty(true);
  ctx.renderSessionParts();
  ctx.showToast(
    'Moved "' + (movedPart.title || getSessionPartTypeDisplayLabel(movedPart.type)) + '" to position ' + (targetIdx + 1)
  );
}

export function renderSessionPartsView(ctx: SessionPartsEditorContext): void {
  ctx.renderSessionGameNotesBanner();
  const container = document.getElementById('sessionPartsContainer');
  const totalEl = document.getElementById('totalSessionMinutes');
  if (!container) return;
  const parts = ctx.getCurrentSessionParts();
  let totalMins = 0;

  if (parts.length === 0) {
    container.innerHTML =
      '<div class="card no-clean-preview" style="margin-bottom:16px;padding:24px;text-align:center;border:2px dashed #cbd5e1;background:#f8fafc;">' +
        '<div style="font-size:0.95rem;font-weight:800;color:#0A2647;margin-bottom:6px;">No session activities added yet</div>' +
        '<div style="font-size:0.78rem;color:#64748b;margin-bottom:14px;">Add individual parts below (including + Team Talk) or load the standard training flow.</div>' +
        '<button type="button" class="btn btn-primary btn-sm load-standard-template-inline-btn">&#128203; Load Standard Template (Team Talk &rarr; Warm-Up &rarr; Technical &rarr; Technical &rarr; Scrimmage &rarr; Devotional)</button>' +
      '</div>';
    if (totalEl) totalEl.textContent = '0';
    const inlineTplBtn = container.querySelector('.load-standard-template-inline-btn') as HTMLButtonElement | null;
    if (inlineTplBtn) {
      inlineTplBtn.onclick = () => {
        const topTplBtn = document.getElementById('loadStandardTemplateBtn');
        if (topTplBtn) topTplBtn.click();
      };
    }
    return;
  }

  const isReadOnly = Boolean(
    ctx.isSessionReadOnlyView &&
      ctx.currentEditingSessionId &&
      ctx.savedSessions.some(s => s.id === ctx.currentEditingSessionId)
  );
  const goalsList = getActiveRosterGoalsSummary(ctx.rosterPlayers);
  const filmPool = getSessionWatchedFilmPool(ctx);

  container.innerHTML = parts
    .map((part: SessionPart & Record<string, any>, idx: number) => {
      totalMins += Number(part.duration || 0);
      const resolvedGif = resolveDrillMediaUrl(part.gifUrl);
      const typeLower = String(part.type || '').toLowerCase();
      const isTeamTalk = isTeamTalkPart(part);
      const isScrimmage = typeLower === 'scrimmage' || /scrimmage/i.test(String(part.title || ''));
      const isWarmup =
        typeLower === 'warmup' ||
        /warm[\s-]?up/i.test(typeLower) ||
        /warm[\s-]?up/i.test(String(part.title || ''));
      const showMediaBox = !isTeamTalk && (Boolean(resolvedGif) || (!isScrimmage && !isWarmup));
      const partVidMeta = !isTeamTalk ? getDrillVideoMeta(part) : null;
      const partCreatorTagHtml = !isTeamTalk ? renderDrillCreatorTagHtml(part) : '';

      let bodyHtml = '';
      if (isTeamTalk) {
        bodyHtml = renderTeamTalkBodyHtml(part, idx, isReadOnly, goalsList, filmPool);
      } else {
        const notesLabel = isWarmup ? 'Dynamics' : 'Setup &amp; Rules';
        const partExtraLinksHtml = renderDrillExtraLinksHtml(part.extraLinks || '');
        const hasAnyMedia = Boolean(resolvedGif) || Boolean(partVidMeta);
        const effectiveMediaBox = isReadOnly ? hasAnyMedia : showMediaBox || Boolean(partVidMeta);
        const partVarChipsHtml = renderDrillVariationChipsHtml(part, 'part-var-chip-btn', 'data-part-vid-idx', idx);
        const mediaSlotHtml =
          (partVidMeta ? renderDrillVideoThumbHtml(part, 'data-part-vid-idx="' + idx + '"') : '') +
          partVarChipsHtml +
          (resolvedGif
            ? '<div class="gif-preview-wrap session-part-gif-wrap" data-part-idx="' + idx + '">' +
                '<img src="' + escapeHtml(resolvedGif) + '" data-raw-path="' + escapeHtml(part.gifUrl || '') + '" data-fallback-step="0" onerror="handleDrillGifError(this, this.getAttribute(\'data-raw-path\'))" alt="Drill GIF" class="gif-preview-img">' +
                '<span class="gif-enlarge-hint no-clean-preview">&#128269; Click to Enlarge</span>' +
              '</div>'
            : !hasAnyMedia
              ? '<div style="padding:24px;color:#64748b;font-size:0.8rem;">No GIF diagram or video attached</div>'
              : '');

        const cpReadonlyHtml = renderBulletListHtml(part.coachingPoints, { boxClass: 'readonly-bullet-box cp-accent' });
        const notesReadonlyHtml = renderBulletListHtml(part.notes, { boxClass: 'readonly-bullet-box' });

        const pointsSectionHtml = isReadOnly
          ? cpReadonlyHtml
            ? '<div><label class="label">Coaching Points</label>' + cpReadonlyHtml + '</div>'
            : ''
          : '<div><label class="label">Coaching Points</label><div class="part-bullet-mount" data-part-idx="' + idx + '" data-field="coachingPoints"></div></div>';

        const notesSectionHtml = isReadOnly
          ? notesReadonlyHtml
            ? '<div><label class="label">' + notesLabel + '</label>' + notesReadonlyHtml + '</div>'
            : ''
          : '<div><label class="label">' + notesLabel + '</label><div class="part-bullet-mount" data-part-idx="' + idx + '" data-field="notes"></div></div>';

        if (isReadOnly) {
          const hasPointsOrLinks = Boolean(pointsSectionHtml || notesSectionHtml || partExtraLinksHtml);
          bodyHtml = effectiveMediaBox
            ? '<div class="part-body">' +
                '<div class="gif-drop-box">' + mediaSlotHtml + '</div>' +
                '<div style="display:flex;flex-direction:column;gap:10px;">' +
                  (hasPointsOrLinks
                    ? pointsSectionHtml + notesSectionHtml + partExtraLinksHtml
                    : '<div class="readonly-bullet-box" style="color:#64748b;font-size:0.8rem;">No coaching bullets added.</div>') +
                '</div>' +
              '</div>'
            : hasPointsOrLinks
              ? '<div class="part-body no-media">' +
                  pointsSectionHtml +
                  notesSectionHtml +
                  (partExtraLinksHtml ? '<div style="grid-column:1 / -1;">' + partExtraLinksHtml + '</div>' : '') +
                '</div>'
              : '';
        } else {
          bodyHtml = effectiveMediaBox
            ? '<div class="part-body">' +
                '<div class="gif-drop-box">' + mediaSlotHtml + '</div>' +
                '<div style="display:flex;flex-direction:column;gap:10px;">' +
                  pointsSectionHtml +
                  notesSectionHtml +
                  partExtraLinksHtml +
                '</div>' +
              '</div>'
            : '<div class="part-body no-media">' +
                pointsSectionHtml +
                notesSectionHtml +
                (partExtraLinksHtml ? '<div style="grid-column:1 / -1;">' + partExtraLinksHtml + '</div>' : '') +
              '</div>';
        }
      }

      const scrimmagePanelHtml = isScrimmage ? renderScrimmagePanelHtml(part, idx, isReadOnly, ctx) : '';

      return (
        '<div class="session-part-card' + (isTeamTalk ? ' teamtalk-part-card' : '') + '" data-part-idx="' + idx + '"' + (isTeamTalk ? ' style="border-left:5px solid #0A2647;"' : '') + '>' +
          '<div class="part-header"' + (isReadOnly ? ' style="cursor:default;"' : ' draggable="true" data-part-idx="' + idx + '" title="Drag header or type badge to reorder this part"') + '>' +
            '<div class="part-header-left">' +
              '<span class="' + (isReadOnly ? '' : 'part-drag-handle') + '" data-part-idx="' + idx + '" style="display:inline-flex;align-items:center;gap:6px;">' +
                (!isReadOnly ? '<span class="part-drag-grip" aria-hidden="true">&#8942;&#8942;</span>' : '') +
                '<span class="badge badge-navy">' + escapeHtml(getSessionPartTypeDisplayLabel(part.type)) + '</span>' +
              '</span>' +
              (partVidMeta ? '<span class="badge badge-red">' + partVidMeta.badgeText + '</span>' : '') +
              partCreatorTagHtml +
              (isReadOnly
                ? '<div class="part-title-readonly">' + escapeHtml(part.title || getSessionPartTypeDisplayLabel(part.type)) + '</div>'
                : '<input type="text" class="part-title-input" data-part-idx="' + idx + '" value="' + escapeHtml(part.title || '') + '">') +
            '</div>' +
            '<div class="part-header-right">' +
              (!isReadOnly && !isScrimmage && !isTeamTalk
                ? '<button type="button" class="btn btn-outline btn-sm pick-drill-for-part-btn no-clean-preview" data-part-idx="' + idx + '" style="font-size:0.74rem;padding:4px 9px;">&#128218; Pick Drill</button>'
                : '') +
              (isReadOnly
                ? '<span class="part-dur-readonly">' + (part.duration || 15) + ' min</span>'
                : '<span class="duration-pill"><input type="number" class="part-dur-input" data-part-idx="' + idx + '" value="' + (part.duration || 15) + '" min="1" max="120"> min</span>') +
              (!isReadOnly
                ? '<button type="button" class="btn btn-danger btn-sm remove-part-btn no-clean-preview" data-part-idx="' + idx + '">&times;</button>'
                : '') +
            '</div>' +
          '</div>' +
          bodyHtml +
          scrimmagePanelHtml +
        '</div>'
      );
    })
    .join('');

  if (totalEl) totalEl.textContent = String(totalMins);

  if (!isReadOnly) {
    container.querySelectorAll('.part-bullet-mount').forEach(mountEl => {
      const pIdx = parseInt(mountEl.getAttribute('data-part-idx') || '-1', 10);
      const field = mountEl.getAttribute('data-field');
      const partObj = parts[pIdx];
      if (!partObj || !field) return;
      const isDyn = (partObj.type || '').toLowerCase() === 'warmup' && field === 'notes';
      mountBulletEditor(mountEl as HTMLElement, partObj[field] || '', {
        placeholderMain:
          field === 'coachingPoints'
            ? 'Add coaching point (e.g. Open body shape on first touch)...'
            : isDyn
              ? 'Add warm-up dynamic...'
              : 'Add setup or rule...',
        placeholderSub: 'Add subpoint detail...',
        onChange: serializedVal => {
          if (parts[pIdx]) {
            parts[pIdx][field] = serializedVal;
            ctx.markSessionDirty(true);
          }
        }
      });
    });

    const clearPartDropHighlights = () => {
      container.querySelectorAll('.session-part-card').forEach(c => {
        c.classList.remove('drag-over-top', 'drag-over-bottom', 'part-dragging');
      });
    };

    container.querySelectorAll('.part-header').forEach(node => {
      const headerEl = node as HTMLElement;
      const partIdx = parseInt(headerEl.dataset.partIdx || '-1', 10);
      const cardEl = headerEl.closest('.session-part-card');
      if (!cardEl) return;

      headerEl.addEventListener('mousedown', e => {
        const target = e.target as HTMLElement | null;
        const isInteractiveControl = Boolean(target && target.closest('button, select, input, textarea, a'));
        headerEl.setAttribute('draggable', isInteractiveControl ? 'false' : 'true');
      });
      headerEl.addEventListener('mouseup', () => headerEl.setAttribute('draggable', 'true'));
      headerEl.addEventListener('dragstart', e => {
        const target = e.target as HTMLElement | null;
        if (target && target.closest && target.closest('button, select, input, textarea')) {
          e.preventDefault();
          return;
        }
        ctx.setDraggedPartIdx(partIdx);
        const dt = (e as DragEvent).dataTransfer;
        if (dt) {
          dt.effectAllowed = 'move';
          dt.setData('application/x-afc-session-part', String(partIdx));
          if (typeof dt.setDragImage === 'function') {
            try { dt.setDragImage(cardEl, 28, 22); } catch { /* ignore */ }
          }
        }
        requestAnimationFrame(() => cardEl.classList.add('part-dragging'));
      });
      headerEl.addEventListener('dragend', () => {
        ctx.setDraggedPartIdx(null);
        headerEl.setAttribute('draggable', 'true');
        clearPartDropHighlights();
      });
    });

    container.querySelectorAll('.part-drag-handle').forEach(node => {
      const handleEl = node as HTMLElement;
      const fromIdx = parseInt(handleEl.dataset.partIdx || '-1', 10);
      let touchHoverIdx: number | null = null;
      let touchInsertAfter = false;
      handleEl.addEventListener('touchstart', () => {
        ctx.setDraggedPartIdx(fromIdx);
        touchHoverIdx = null;
        const cardEl = handleEl.closest('.session-part-card');
        if (cardEl) cardEl.classList.add('part-dragging');
      }, { passive: true });
      handleEl.addEventListener('touchmove', e => {
        if (ctx.getDraggedPartIdx() === null) return;
        const pt = (e as TouchEvent).touches && (e as TouchEvent).touches[0];
        if (!pt) return;
        e.preventDefault();
        const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
        const hoveredCard = elUnder && (elUnder.closest('.session-part-card') as HTMLElement | null);
        container.querySelectorAll('.session-part-card').forEach(c => c.classList.remove('drag-over-top', 'drag-over-bottom'));
        if (hoveredCard) {
          const toIdx = parseInt(hoveredCard.dataset.partIdx || '-1', 10);
          if (!isNaN(toIdx) && toIdx !== fromIdx) {
            const rect = hoveredCard.getBoundingClientRect();
            touchInsertAfter = pt.clientY >= rect.top + rect.height / 2;
            touchHoverIdx = toIdx;
            hoveredCard.classList.add(touchInsertAfter ? 'drag-over-bottom' : 'drag-over-top');
            return;
          }
        }
        touchHoverIdx = null;
      }, { passive: false });
      handleEl.addEventListener('touchend', () => {
        const targetIdx = touchHoverIdx;
        const insertAfter = touchInsertAfter;
        ctx.setDraggedPartIdx(null);
        touchHoverIdx = null;
        clearPartDropHighlights();
        if (targetIdx !== null && targetIdx !== fromIdx) {
          reorderSessionPartsTask(fromIdx, targetIdx, insertAfter, ctx);
        }
      });
    });

    container.querySelectorAll('.session-part-card').forEach(node => {
      const cardEl = node as HTMLElement;
      const toIdx = parseInt(cardEl.dataset.partIdx || '-1', 10);
      cardEl.addEventListener('dragover', e => {
        const dragged = ctx.getDraggedPartIdx();
        if (dragged === null) return;
        e.preventDefault();
        if ((e as DragEvent).dataTransfer) (e as DragEvent).dataTransfer!.dropEffect = 'move';
        if (dragged === toIdx) {
          cardEl.classList.remove('drag-over-top', 'drag-over-bottom');
          return;
        }
        const rect = cardEl.getBoundingClientRect();
        const insertAfter = (e as DragEvent).clientY >= rect.top + rect.height / 2;
        cardEl.classList.toggle('drag-over-bottom', insertAfter);
        cardEl.classList.toggle('drag-over-top', !insertAfter);
      });
      cardEl.addEventListener('dragleave', e => {
        if (ctx.getDraggedPartIdx() === null) return;
        const rel = (e as DragEvent).relatedTarget as Node | null;
        if (!rel || !cardEl.contains(rel)) cardEl.classList.remove('drag-over-top', 'drag-over-bottom');
      });
      cardEl.addEventListener('drop', e => {
        const fromIdx = ctx.getDraggedPartIdx();
        if (fromIdx === null) return;
        e.preventDefault(); e.stopPropagation();
        const rect = cardEl.getBoundingClientRect();
        const insertAfter = (e as DragEvent).clientY >= rect.top + rect.height / 2;
        ctx.setDraggedPartIdx(null);
        clearPartDropHighlights();
        reorderSessionPartsTask(fromIdx, toIdx, insertAfter, ctx);
      });
    });
  }

  container.querySelectorAll('.part-title-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onchange = () => {
      parts[parseInt(inp.dataset.partIdx || '-1', 10)].title = inp.value;
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });
  container.querySelectorAll('.part-dur-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onchange = () => {
      parts[parseInt(inp.dataset.partIdx || '-1', 10)].duration = parseInt(inp.value, 10) || 10;
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });
  container.querySelectorAll('.part-cp-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.oninput = () => {
      parts[parseInt(inp.dataset.partIdx || '-1', 10)].coachingPoints = inp.value;
      ctx.markSessionDirty(true);
    };
  });
  container.querySelectorAll('.part-notes-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.oninput = () => {
      parts[parseInt(inp.dataset.partIdx || '-1', 10)].notes = inp.value;
      ctx.markSessionDirty(true);
    };
  });
  container.querySelectorAll('.pick-drill-for-part-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      const pType = partObj ? String(partObj.type || '') : '';
      ctx.openInBuilderDrillDrawer({ targetPartIdx: pIdx, presetCategory: pType });
    };
  });
  container.querySelectorAll('.remove-part-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      parts.splice(parseInt(btn.dataset.partIdx || '-1', 10), 1);
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });

  hydrateVimeoThumbCards(container);
  container.querySelectorAll('.drill-video-thumb-card[data-part-vid-idx], .part-var-chip-btn[data-part-vid-idx]').forEach(node => {
    const el = node as HTMLElement;
    el.onclick = () => {
      const p = parts[parseInt(el.getAttribute('data-part-vid-idx') || '-1', 10)];
      const varIdxRaw = el.getAttribute('data-var-idx');
      const variationIndex = varIdxRaw !== null ? parseInt(varIdxRaw, 10) : 0;
      if (p) ctx.openDrillVideoInModal(p, { variationIndex });
    };
  });
  container.querySelectorAll('.session-part-gif-wrap').forEach(node => {
    const wrap = node as HTMLElement;
    wrap.onclick = () => {
      const p = parts[parseInt(wrap.dataset.partIdx || '-1', 10)];
      if (p) ctx.openEnlargedDiagramModal(p);
    };
  });

  bindTeamTalkPanelEvents(container, ctx, goalsList, filmPool);
  bindScrimmageBoardEvents(container, isReadOnly, ctx);
}
