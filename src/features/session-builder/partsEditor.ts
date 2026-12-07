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
import { openCustomPromptModal } from '../../core/uiFeedback.ts';
import {
  deleteWarmupPresetTemplate,
  getAllWarmupTemplates,
  getSessionPartTypeDisplayLabel,
  isTeamTalkPart,
  loadHiddenBuiltinWarmupIds,
  restoreHiddenBuiltinWarmups,
  saveCustomWarmupTemplate
} from './templates.ts';

export interface SessionPartsEditorContext extends TeamTalkContext, ScrimmageBoardContext {
  currentUserRole?: string;
  userTeams?: string[];
  isSessionReadOnlyView: boolean;
  currentEditingSessionId: string | null;
  savedSessions: SessionRecord[];
  getDraggedPartIdx: () => number | null;
  setDraggedPartIdx: (idx: number | null) => void;
  renderSessionGameNotesBanner: () => void;
  openInBuilderDrillDrawer: (opts: { targetPartIdx: number; presetCategory: string }) => void;
  openDrillVideoInModal: (part: Record<string, any>, opts?: Record<string, any>) => void;
  openEnlargedDiagramModal: (part: Record<string, any>) => void;
  onSelectPlayerTeam?: (teamName: string) => void;
  onSelectPlayerSessionId?: (sessId: string) => void;
  isCurrentSessionReviewed?: (sessId: string | null) => boolean;
  onTogglePlayerSessionReview?: (sessId: string) => void;
  getSessionReviewSummary?: (sessId: string | null) => {
    reviewers: Array<{ email: string; name: string; role: string; reviewedAt: number }>;
    totalCount: number;
    playerCount: number;
  };
  getVideoWatchSummaryForItem?: (item: Record<string, any>) => {
    totalWatches: number;
    uniqueWatchers: number;
  };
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

export function renderPlayerSessionOverviewCard(
  ctx: SessionPartsEditorContext,
  goalsList: ReturnType<typeof getActiveRosterGoalsSummary>
): void {
  const overviewEl = document.getElementById('playerSessionReadOnlyOverview');
  if (!overviewEl) return;
  const isPlayerView = ctx.currentUserRole === 'Player';
  if (!isPlayerView) {
    overviewEl.style.display = 'none';
    overviewEl.innerHTML = '';
    return;
  }

  const teams = Array.isArray(ctx.userTeams) && ctx.userTeams.length ? ctx.userTeams : ctx.activeTeamName ? [ctx.activeTeamName] : [];
  const sessions = [...(Array.isArray(ctx.savedSessions) ? ctx.savedSessions : [])].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  const goalsChipsHtml =
    goalsList.length === 0
      ? '<span style="font-size:0.78rem;color:#64748b;">No active player goals posted for this squad yet.</span>'
      : goalsList
          .slice(0, 12)
          .map(
            g =>
              '<span class="tag-chip" style="background:#eff6ff;border-color:#bfdbfe;color:#0A2647;font-weight:700;">' +
              escapeHtml(g.text) +
              '</span>'
          )
          .join('');

  overviewEl.style.display = 'block';
  overviewEl.innerHTML =
    '<div class="card" style="border-left:5px solid #0A2647;">' +
      '<div class="card-header">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
          '<span class="badge badge-navy">Player Read-Only View</span>' +
          '<strong style="font-size:0.95rem;color:#0A2647;">Session Plan, Team Focus &amp; Goals</strong>' +
        '</div>' +
        '<div id="playerSessionReviewSlot" style="display:flex;align-items:center;gap:8px;"></div>' +
      '</div>' +
      '<div class="card-body" style="display:flex;flex-direction:column;gap:12px;padding:14px 18px;">' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;align-items:end;">' +
          '<div>' +
            '<label class="label">Your Assigned Team(s)</label>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
              (teams.length === 0
                ? '<span style="font-size:0.78rem;color:#64748b;">No teams assigned</span>'
                : teams
                    .map(t => {
                      const active = t === ctx.activeTeamName;
                      return (
                        '<button type="button" class="btn btn-sm ' +
                        (active ? 'btn-primary' : 'btn-outline') +
                        ' player-switch-team-btn" data-team="' +
                        escapeHtml(t) +
                        '">' +
                        escapeHtml(t) +
                        '</button>'
                      );
                    })
                    .join('')) +
            '</div>' +
          '</div>' +
          '<div>' +
            '<label class="label" for="playerSessionPickerSelect">Select Training Session</label>' +
            '<select id="playerSessionPickerSelect" class="select">' +
              (sessions.length === 0
                ? '<option value="">No saved sessions posted yet</option>'
                : sessions
                    .map(
                      s =>
                        '<option value="' +
                        escapeHtml(s.id) +
                        '"' +
                        (s.id === ctx.currentEditingSessionId ? ' selected' : '') +
                        '>' +
                        escapeHtml((s.date || 'TBD') + ' • ' + (s.title || 'Training Session')) +
                        '</option>'
                    )
                    .join('')) +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div style="border-top:1px solid #e2e8f0;padding-top:10px;">' +
          '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;color:#0A2647;margin-bottom:6px;">Squad Session Goals &amp; Focus Areas</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + goalsChipsHtml + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

  overviewEl.querySelectorAll('.player-switch-team-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const nextTeam = btn.getAttribute('data-team') || '';
      if (nextTeam && typeof ctx.onSelectPlayerTeam === 'function') {
        ctx.onSelectPlayerTeam(nextTeam);
      }
    };
  });
  const sessSelect = document.getElementById('playerSessionPickerSelect') as HTMLSelectElement | null;
  if (sessSelect) {
    sessSelect.onchange = () => {
      if (sessSelect.value && typeof ctx.onSelectPlayerSessionId === 'function') {
        ctx.onSelectPlayerSessionId(sessSelect.value);
      }
    };
  }

  const reviewSlot = document.getElementById('playerSessionReviewSlot');
  if (reviewSlot) {
    const activeSessId = ctx.currentEditingSessionId && sessions.some(s => s.id === ctx.currentEditingSessionId)
      ? ctx.currentEditingSessionId
      : (sessions[0] && sessions[0].id) || null;
    if (activeSessId && typeof ctx.onTogglePlayerSessionReview === 'function') {
      const reviewed = Boolean(ctx.isCurrentSessionReviewed && ctx.isCurrentSessionReviewed(activeSessId));
      const revSum = ctx.getSessionReviewSummary ? ctx.getSessionReviewSummary(activeSessId) : null;
      reviewSlot.innerHTML =
        (revSum && revSum.playerCount > 0
          ? '<span style="font-size:0.72rem;font-weight:700;color:#64748b;">' + revSum.playerCount + ' player' + (revSum.playerCount === 1 ? '' : 's') + ' reviewed</span>'
          : '') +
        '<button type="button" id="playerToggleSessionReviewedBtn" class="btn btn-sm ' +
        (reviewed ? 'btn-emerald' : 'btn-outline') +
        '">' +
        (reviewed ? '&#10003; Session Reviewed' : '&#10003; Mark Session Reviewed') +
        '</button>';
      const revBtn = document.getElementById('playerToggleSessionReviewedBtn') as HTMLButtonElement | null;
      if (revBtn) {
        revBtn.onclick = () => ctx.onTogglePlayerSessionReview!(activeSessId);
      }
    } else {
      reviewSlot.innerHTML = '';
    }
  }
}

export function renderCoachSessionEngagementSummaryCard(
  ctx: SessionPartsEditorContext,
  parts: Array<SessionPart & Record<string, any>>
): void {
  const cardEl = document.getElementById('sessionEngagementSummaryCard');
  if (!cardEl) return;
  const isPlayerView = ctx.currentUserRole === 'Player';
  const savedSess =
    ctx.currentEditingSessionId && ctx.savedSessions.find(s => s.id === ctx.currentEditingSessionId);
  if (isPlayerView || !savedSess) {
    cardEl.style.display = 'none';
    cardEl.innerHTML = '';
    return;
  }

  const revSum = ctx.getSessionReviewSummary
    ? ctx.getSessionReviewSummary(savedSess.id)
    : { reviewers: [], totalCount: 0, playerCount: 0 };

  const videoItems: Array<{ title: string; totalWatches: number; uniqueWatchers: number }> = [];
  const seenVidTitles = new Set<string>();
  parts.forEach(part => {
    const hasVid = getDrillVideoMeta(part);
    if (hasVid) {
      const key = String(part.title || hasVid.url || '').trim().toLowerCase();
      if (key && !seenVidTitles.has(key)) {
        seenVidTitles.add(key);
        const w = ctx.getVideoWatchSummaryForItem ? ctx.getVideoWatchSummaryForItem(part) : { totalWatches: 0, uniqueWatchers: 0 };
        videoItems.push({
          title: String(part.title || 'Session Drill Clip'),
          totalWatches: w.totalWatches,
          uniqueWatchers: w.uniqueWatchers
        });
      }
    }
  });

  cardEl.style.display = 'block';
  cardEl.innerHTML =
    '<div class="card-header">' +
      '<div>' +
        '<h3 style="margin:0;font-size:0.95rem;font-weight:800;color:#0A2647;">Player Session Reviews &amp; Video Watch Tally</h3>' +
        '<p style="margin:2px 0 0;font-size:0.75rem;color:#64748b;">' +
          revSum.totalCount + ' session review' + (revSum.totalCount === 1 ? '' : 's') +
          (videoItems.length ? ' • ' + videoItems.reduce((s, v) => s + v.totalWatches, 0) + ' full video watch(es)' : '') +
        '</p>' +
      '</div>' +
      '<span class="badge ' + (revSum.totalCount > 0 ? 'badge-emerald' : 'badge-navy') + '">' +
        revSum.totalCount + ' Reviewed' +
      '</span>' +
    '</div>' +
    '<div class="card-body" style="display:flex;flex-direction:column;gap:10px;">' +
      (revSum.reviewers.length === 0
        ? '<div style="font-size:0.78rem;color:#64748b;">No players have marked this session plan reviewed yet.</div>'
        : '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
            revSum.reviewers
              .map(
                r =>
                  '<span class="tag-chip" style="background:#ecfdf5;border-color:#a7f3d0;color:#065f46;font-weight:700;">&#10003; ' +
                  escapeHtml(r.name || r.email) +
                  '</span>'
              )
              .join('') +
          '</div>') +
      (videoItems.length > 0
        ? '<div style="border-top:1px solid #e2e8f0;padding-top:8px;display:flex;flex-wrap:wrap;gap:8px;">' +
            videoItems
              .map(
                v =>
                  '<span class="badge badge-navy">' +
                  escapeHtml(v.title) +
                  ': ' +
                  v.totalWatches +
                  ' full watch' +
                  (v.totalWatches === 1 ? '' : 'es') +
                  (v.uniqueWatchers > 0 ? ' (' + v.uniqueWatchers + ' viewer' + (v.uniqueWatchers === 1 ? '' : 's') + ')' : '') +
                  '</span>'
              )
              .join('') +
          '</div>'
        : '') +
    '</div>';
}

export function renderSessionPartsView(ctx: SessionPartsEditorContext): void {
  ctx.renderSessionGameNotesBanner();
  const container = document.getElementById('sessionPartsContainer');
  const totalEl = document.getElementById('totalSessionMinutes');
  if (!container) return;
  const parts = ctx.getCurrentSessionParts();
  const isPlayerView = ctx.currentUserRole === 'Player';
  const goalsList = getActiveRosterGoalsSummary(ctx.rosterPlayers);
  renderPlayerSessionOverviewCard(ctx, goalsList);
  renderCoachSessionEngagementSummaryCard(ctx, parts);

  let totalMins = 0;

  if (parts.length === 0) {
    container.innerHTML = isPlayerView
      ? '<div class="card" style="margin-bottom:16px;padding:24px;text-align:center;border:1px solid #cbd5e1;background:#f8fafc;">' +
          '<div style="font-size:0.95rem;font-weight:800;color:#0A2647;margin-bottom:4px;">No session activities posted for this session yet</div>' +
          '<div style="font-size:0.78rem;color:#64748b;">Pick another training date above or check Calendar for upcoming sessions.</div>' +
        '</div>'
      : '<div class="card no-clean-preview" style="margin-bottom:16px;padding:24px;text-align:center;border:2px dashed #cbd5e1;background:#f8fafc;">' +
          '<div style="font-size:0.95rem;font-weight:800;color:#0A2647;margin-bottom:6px;">No session activities added yet</div>' +
          '<div style="font-size:0.78rem;color:#64748b;margin-bottom:14px;">Add individual parts below (including + Team Talk) or load the standard training flow.</div>' +
          '<button type="button" class="btn btn-primary btn-sm load-standard-template-inline-btn">&#128203; Load Standard Template (Team Talk &rarr; Warm-Up &rarr; Technical &rarr; Technical &rarr; Scrimmage &rarr; Devotional)</button>' +
        '</div>';
    if (totalEl) totalEl.textContent = '0';
    const inlineTplBtn = container.querySelector('.load-standard-template-inline-btn') as HTMLButtonElement | null;
    if (inlineTplBtn && !isPlayerView) {
      inlineTplBtn.onclick = () => {
        const topTplBtn = document.getElementById('loadStandardTemplateBtn');
        if (topTplBtn) topTplBtn.click();
      };
    }
    return;
  }

  const isSavedReadOnly = Boolean(
    ctx.isSessionReadOnlyView &&
      ctx.currentEditingSessionId &&
      ctx.savedSessions.some(s => s.id === ctx.currentEditingSessionId)
  );
  const isReadOnly = isPlayerView || isSavedReadOnly;
  const canSaveScrimmageOnly = !isPlayerView && isSavedReadOnly;
  const scrimmageReadOnly = isPlayerView ? true : isReadOnly && !ctx.scrimmageEditUnlocked;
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

        const hiddenBuiltinCount = loadHiddenBuiltinWarmupIds().length;
        const warmupTemplateBarHtml =
          isWarmup && !isReadOnly
            ? '<div class="warmup-template-bar no-clean-preview">' +
                '<span class="warmup-template-label">Warm-Up Preset</span>' +
                '<select class="select warmup-template-select" data-part-idx="' + idx + '" aria-label="Choose a reusable warm-up template">' +
                  '<option value="">Select a saved warm-up template...</option>' +
                  getAllWarmupTemplates()
                    .map(tpl =>
                      '<option value="' + escapeHtml(tpl.id) + '">' +
                        escapeHtml((tpl.isCustom ? '★ ' : '') + tpl.label) +
                      '</option>'
                    )
                    .join('') +
                '</select>' +
                '<button type="button" class="btn btn-outline btn-sm apply-warmup-template-btn" data-part-idx="' + idx + '">Apply Preset</button>' +
                '<button type="button" class="btn btn-outline btn-sm clear-warmup-activity-btn" data-part-idx="' + idx + '" title="Clear current warm-up title, coaching points, and dynamics">Clear</button>' +
                '<button type="button" class="btn btn-outline btn-sm save-warmup-template-btn" data-part-idx="' + idx + '">+ Save Preset</button>' +
                '<button type="button" class="btn btn-outline btn-sm remove-warmup-template-btn" data-part-idx="' + idx + '" title="Remove selected custom or built-in warm-up preset" style="color:#dc2626;border-color:#fca5a5;">Remove Preset</button>' +
                (hiddenBuiltinCount > 0
                  ? '<button type="button" class="btn btn-outline btn-sm restore-warmup-presets-btn" title="Restore dismissed built-in warm-up presets">Restore Built-Ins (' + hiddenBuiltinCount + ')</button>'
                  : '') +
              '</div>'
            : '';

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
          bodyHtml =
            warmupTemplateBarHtml +
            (effectiveMediaBox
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
                '</div>');
        }
      }

      const scrimmagePanelHtml = isScrimmage
        ? renderScrimmagePanelHtml(part, idx, scrimmageReadOnly, ctx, canSaveScrimmageOnly)
        : '';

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
              (!isReadOnly
                ? '<div class="part-move-arrows no-clean-preview" role="group" aria-label="Reorder session activity">' +
                    '<button type="button" class="btn btn-outline btn-sm move-part-up-btn" data-part-idx="' + idx + '" title="Move activity up"' + (idx === 0 ? ' disabled' : '') + '>&uarr;</button>' +
                    '<button type="button" class="btn btn-outline btn-sm move-part-down-btn" data-part-idx="' + idx + '" title="Move activity down"' + (idx === parts.length - 1 ? ' disabled' : '') + '>&darr;</button>' +
                  '</div>'
                : '') +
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
        const isInteractiveControl = Boolean(target && target.closest('button, select, input, textarea, a, [contenteditable="true"]'));
        headerEl.setAttribute('draggable', isInteractiveControl ? 'false' : 'true');
      });
      headerEl.addEventListener('mouseup', () => headerEl.setAttribute('draggable', 'true'));
      headerEl.addEventListener('dragstart', e => {
        const target = e.target as HTMLElement | null;
        if (target && target.closest && target.closest('button, select, input, textarea, [contenteditable="true"]')) {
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
  container.querySelectorAll('.move-part-up-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      if (pIdx > 0) reorderSessionPartsTask(pIdx, pIdx - 1, false, ctx);
    };
  });
  container.querySelectorAll('.move-part-down-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      if (pIdx >= 0 && pIdx < parts.length - 1) reorderSessionPartsTask(pIdx, pIdx + 1, true, ctx);
    };
  });
  container.querySelectorAll('.apply-warmup-template-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      const sel = container.querySelector('.warmup-template-select[data-part-idx="' + pIdx + '"]') as HTMLSelectElement | null;
      const tplId = sel ? sel.value : '';
      if (!partObj || !tplId) {
        ctx.showToast('Choose a warm-up template from the list first.');
        return;
      }
      const tpl = getAllWarmupTemplates().find(t => t.id === tplId);
      if (!tpl) return;
      partObj.title = tpl.title;
      partObj.duration = tpl.duration;
      partObj.coachingPoints = tpl.coachingPoints;
      partObj.notes = tpl.notes;
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });
  container.querySelectorAll('.clear-warmup-activity-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      if (!partObj) return;
      partObj.title = '';
      partObj.coachingPoints = '';
      partObj.notes = '';
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Cleared warm-up content.');
    };
  });
  container.querySelectorAll('.save-warmup-template-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      if (!partObj) return;
      const defaultTitle = String(partObj.title || 'Custom Warm-Up').trim();
      openCustomPromptModal(
        'Save Warm-Up Preset',
        'Name this reusable warm-up template so you can apply it to future sessions:',
        defaultTitle,
        enteredName => {
          const cleanName = String(enteredName || '').trim();
          if (!cleanName) return;
          saveCustomWarmupTemplate({
            label: cleanName + ' (' + (partObj.duration || 15) + 'm)',
            title: cleanName,
            duration: Number(partObj.duration || 15),
            coachingPoints: String(partObj.coachingPoints || ''),
            notes: String(partObj.notes || '')
          });
          ctx.renderSessionParts();
          ctx.showToast('Warm-Up preset "' + cleanName + '" saved.');
        }
      );
    };
  });
  container.querySelectorAll('.remove-warmup-template-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const sel = container.querySelector('.warmup-template-select[data-part-idx="' + pIdx + '"]') as HTMLSelectElement | null;
      const tplId = sel ? sel.value : '';
      if (!tplId) {
        ctx.showToast('Select a warm-up preset in the dropdown first, then click Remove Preset.');
        return;
      }
      const res = deleteWarmupPresetTemplate(tplId);
      ctx.renderSessionParts();
      if (res.removedCustom) ctx.showToast('Deleted custom warm-up preset.');
      else if (res.hiddenBuiltin) ctx.showToast('Removed built-in preset from dropdown (you can Restore Built-Ins anytime).');
    };
  });
  container.querySelectorAll('.restore-warmup-presets-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      restoreHiddenBuiltinWarmups();
      ctx.renderSessionParts();
      ctx.showToast('Restored built-in warm-up presets.');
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
  bindScrimmageBoardEvents(container, scrimmageReadOnly, ctx);
}
