import { MATCH_STAT_TAG_CATEGORIES } from '../../shared/constants.ts';
import type { MatchStatTag } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { getEligibleGameDayPlayers } from './pitchRenderer.ts';
import {
  captureLiveMatchTimestamp,
  isTurnoverCategory,
  renderCategoryTurnoverListHtml,
  renderMobileTurnoverTriggerHtml,
  syncTurnoverMobileSheet
} from './turnoverLogSheet.ts';
import {
  hasPitchCoordinates,
  isPlottableCategory,
  SHOT_ON_TARGET_CAT,
  syncStatPitchPopupModal,
  type StatPitchModalState
} from './statPitchPlotter.ts';

export interface MatchStatTaggerContext {
  activeTeamName: string;
  activeHalf: number;
  gameLineups: Record<number, Array<Record<string, any>>>;
  gameRosterPlayers: Array<Record<string, any>>;
  rosterPlayers: Array<Record<string, any>>;
  includeTrainOnlyInGame: boolean;
  matchClockSeconds: number;
  getMatchClockSeconds?: () => number;
  matchClockInitialSeconds: number;
  matchClockInterval: ReturnType<typeof setInterval> | null;
  currentUser: { email?: string; displayName?: string } | null;
  getGameMatchStatTags: () => MatchStatTag[];
  setGameMatchStatTags: (next: MatchStatTag[]) => void;
  syncLiveGameStatsToSavedGames?: (opts?: { createIfMissing?: boolean; markClean?: boolean }) => { saved: boolean; gameRecord: Record<string, any> | null };
  markGameDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: { immediate?: boolean }) => unknown;
  renderRoster: () => void;
  showToast: (msg: string) => void;
}

const GOAL_FOR_CAT = 'Goal For';
const GOAL_AGAINST_CAT = 'Goal Against';

let draftScorer = '';
let draftAssist = '';
let turnoverMobileSheetOpen = false;
const pitchModalState: StatPitchModalState = {
  isOpen: false,
  pendingTagId: null,
  selectedTagId: null,
  filterMode: 'all',
  periodFilter: 'all'
};

function adjustScoreboardInput(inputId: string, delta: number): void {
  const inp = document.getElementById(inputId) as HTMLInputElement | null;
  if (!inp) return;
  const cur = Math.max(0, parseInt(inp.value || '0', 10) || 0);
  inp.value = String(Math.max(0, cur + delta));
}

function buildPlayerSelectOptions(
  eligible: Array<Record<string, any>>,
  onPitchOrder: Array<{ name: string; pos: string }>,
  benchOptions: Array<Record<string, any>>,
  selectedVal: string,
  emptyLabel: string
): string {
  const halfOpts =
    onPitchOrder.length > 0
      ? '<optgroup label="On Pitch">' +
        onPitchOrder
          .map(
            p =>
              '<option value="' +
              escapeHtml(p.name) +
              '"' +
              (selectedVal === p.name ? ' selected' : '') +
              '>' +
              escapeHtml(formatPlayerShortName(p.name) + (p.pos ? ' (' + p.pos + ')' : '')) +
              '</option>'
          )
          .join('') +
        '</optgroup>'
      : '';
  const benchHtml =
    benchOptions.length > 0
      ? '<optgroup label="Squad / Bench">' +
        benchOptions
          .map(
            p =>
              '<option value="' +
              escapeHtml(p.name) +
              '"' +
              (selectedVal === p.name ? ' selected' : '') +
              '>' +
              escapeHtml(formatPlayerShortName(p.name) + (p.trainOnly ? ' [Train Only]' : '')) +
              '</option>'
          )
          .join('') +
        '</optgroup>'
      : '';
  const baseOpt = '<option value="">' + escapeHtml(emptyLabel) + '</option>';
  return eligible.length === 0 ? baseOpt : baseOpt + halfOpts + benchHtml;
}

export function renderMatchStatTaggerView(ctx: MatchStatTaggerContext): void {
  const container = document.getElementById('liveMatchStatTaggerPanel');
  if (!container) return;

  const eligible = getEligibleGameDayPlayers(ctx.gameRosterPlayers, ctx.includeTrainOnlyInGame);
  const activeHalfSlots = Array.isArray(ctx.gameLineups && ctx.gameLineups[ctx.activeHalf])
    ? ctx.gameLineups[ctx.activeHalf]
    : [];
  const onPitchOrder: Array<{ name: string; pos: string }> = [];
  const onPitchSet = new Set<string>();

  activeHalfSlots.forEach(slot => {
    const pName = String((slot && slot.playerName) || '').trim();
    if (!pName) return;
    const key = pName.toLowerCase();
    if (onPitchSet.has(key)) return;
    if (!eligible.some(ep => String(ep.name || '').trim().toLowerCase() === key)) return;
    onPitchSet.add(key);
    onPitchOrder.push({ name: pName, pos: String(slot.pos || '') });
  });

  const benchOptions = eligible.filter(ep => !onPitchSet.has(String(ep.name || '').trim().toLowerCase()));
  const validNames = new Set(eligible.map(ep => String(ep.name || '').trim()));
  if (draftScorer && !validNames.has(draftScorer)) draftScorer = '';
  if (draftAssist && !validNames.has(draftAssist)) draftAssist = '';

  const tags = Array.isArray(ctx.getGameMatchStatTags()) ? ctx.getGameMatchStatTags() : [];
  if (pitchModalState.pendingTagId && !tags.some(t => t.id === pitchModalState.pendingTagId)) {
    pitchModalState.pendingTagId = null;
  }
  if (pitchModalState.selectedTagId && !tags.some(t => t.id === pitchModalState.selectedTagId)) {
    pitchModalState.selectedTagId = null;
  }

  const statCountersHtml = MATCH_STAT_TAG_CATEGORIES.map(c => {
    const catTags = tags
      .filter(t => t.category === c.label)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const count = catTags.length;
    const perCardListHtml = isTurnoverCategory(c.label) ? renderCategoryTurnoverListHtml(catTags) : '';
    return (
      '<div class="stat-tagger-metric-box" style="display:flex;flex-direction:column;justify-content:space-between;gap:8px;">' +
        '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;">' +
          '<div class="stat-tagger-metric-label">' + escapeHtml(c.label) + '</div>' +
          '<div class="stat-tagger-metric-val" style="margin-top:0;font-size:1.25rem;line-height:1;">' + count + '</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px;">' +
          '<button type="button" class="btn btn-primary btn-sm stat-quick-inc-btn" data-stat-cat="' + escapeHtml(c.label) + '" style="flex:1;justify-content:center;font-weight:900;">+1</button>' +
          (count > 0
            ? '<button type="button" class="btn btn-outline btn-sm stat-quick-dec-btn" data-stat-cat="' + escapeHtml(c.label) + '" title="Undo one" style="padding:4px 9px;">-1</button>'
            : '') +
        '</div>' +
        perCardListHtml +
      '</div>'
    );
  }).join('');

  const turnoverLogs = tags
    .filter(t => isTurnoverCategory(t.category))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (turnoverLogs.length === 0) turnoverMobileSheetOpen = false;

  const plottedCount = tags.filter(t => isPlottableCategory(t.category) && hasPitchCoordinates(t)).length;

  const goalLogs = tags
    .filter(t => t.category === GOAL_FOR_CAT || t.category === GOAL_AGAINST_CAT)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const goalsForCount = goalLogs.filter(g => g.category === GOAL_FOR_CAT).length;
  const goalsAgainstCount = goalLogs.filter(g => g.category === GOAL_AGAINST_CAT).length;

  const scorerHtml = buildPlayerSelectOptions(eligible, onPitchOrder, benchOptions, draftScorer, 'Select Goal Scorer...');
  const assistHtml = buildPlayerSelectOptions(eligible, onPitchOrder, benchOptions, draftAssist, 'No Assist (Unassisted)');
  const mobileTurnoverTriggerHtml = renderMobileTurnoverTriggerHtml(turnoverLogs);

  container.innerHTML =
    '<div class="card-body" style="display:flex;flex-direction:column;gap:12px;">' +
      '<div class="stat-tagger-clock-bar" style="flex-wrap:nowrap;gap:6px;">' +
        '<div style="display:flex;align-items:center;gap:5px;flex-wrap:nowrap;min-width:0;">' +
          '<span style="font-size:0.68rem;font-weight:800;color:#475569;text-transform:uppercase;flex-shrink:0;">Half:</span>' +
          '<button type="button" id="statTaggerHalf1Btn" class="btn ' + (ctx.activeHalf === 1 ? 'btn-primary' : 'btn-outline') + ' btn-sm" style="padding:4px 9px;font-size:0.72rem;white-space:nowrap;">1st Half</button>' +
          '<button type="button" id="statTaggerHalf2Btn" class="btn ' + (ctx.activeHalf === 2 ? 'btn-primary' : 'btn-outline') + ' btn-sm" style="padding:4px 9px;font-size:0.72rem;white-space:nowrap;">2nd Half</button>' +
        '</div>' +
        '<button type="button" id="statTaggerViewMapBtn" class="btn btn-primary btn-sm" style="padding:4px 10px;font-size:0.72rem;white-space:nowrap;flex-shrink:0;">View Map' + (plottedCount > 0 ? ' (' + plottedCount + ')' : '') + '</button>' +
      '</div>' +

      '<div class="stat-tagger-metrics-grid">' +
        statCountersHtml +
      '</div>' +
      mobileTurnoverTriggerHtml +

      '<div class="stat-tagger-composer">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:9px;">' +
          '<div class="stat-tagger-metric-val" style="margin-top:0;font-size:0.86rem;">Log Goals &amp; Assists</div>' +
          '<div class="stat-tagger-metric-label" style="font-size:0.74rem;text-transform:none;">Logged: AFC ' + goalsForCount + ' - ' + goalsAgainstCount + ' OPP</div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;align-items:end;">' +
          '<div>' +
            '<label class="label" for="statTaggerGoalScorerSelect">Goal Scorer (AFC)</label>' +
            '<select id="statTaggerGoalScorerSelect" class="select">' + scorerHtml + '</select>' +
          '</div>' +
          '<div>' +
            '<label class="label" for="statTaggerGoalAssistSelect">Assist (Optional)</label>' +
            '<select id="statTaggerGoalAssistSelect" class="select">' + assistHtml + '</select>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
            '<button type="button" id="statLogGoalForBtn" class="btn btn-emerald btn-sm" style="flex:1;justify-content:center;"' + (eligible.length === 0 ? ' disabled' : '') + '>+ Goal For AFC</button>' +
            '<button type="button" id="statLogGoalAgainstBtn" class="btn btn-outline btn-sm" style="flex:1;justify-content:center;border-color:#ef4444;color:#dc2626;">+ Goal Against OPP</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div id="statTaggerLoggedList" style="display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;">' +
        (goalLogs.length === 0
          ? '<div style="font-size:0.78rem;color:#64748b;padding:10px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;">No goals logged yet. Select a scorer and optional assist above to log a goal for AFC, or tap + Goal Against OPP.</div>'
          : goalLogs
              .map(g => {
                const isFor = g.category === GOAL_FOR_CAT;
                return (
                  '<div class="stat-tagger-log-row">' +
                    '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;flex:1;">' +
                      '<span class="badge ' + (isFor ? 'badge-emerald' : 'badge-amber') + '">' + (isFor ? 'Goal For (AFC)' : 'Goal Against (OPP)') + '</span>' +
                      (isFor
                        ? '<strong style="font-size:0.82rem;">' + escapeHtml(formatPlayerShortName(g.playerName || 'AFC')) + '</strong>' +
                          (g.assistPlayerName
                            ? '<span style="font-size:0.76rem;opacity:0.82;font-weight:700;">&bull; Assist: ' + escapeHtml(formatPlayerShortName(g.assistPlayerName)) + '</span>'
                            : '')
                        : '<span style="font-size:0.78rem;opacity:0.82;font-weight:700;">Opponent Goal</span>') +
                      (g.half ? '<span style="font-size:0.68rem;color:#64748b;">(' + (g.half === 2 ? '2H' : '1H') + ')</span>' : '') +
                    '</div>' +
                    '<button type="button" class="stat-tag-remove-btn" data-tag-id="' + escapeHtml(g.id) + '" title="Remove goal" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:1rem;cursor:pointer;padding:0 4px;">&times;</button>' +
                  '</div>'
                );
              })
              .join('')) +
      '</div>' +
    '</div>';

  document.getElementById('statTaggerHalf1Btn')?.addEventListener('click', () => {
    document.getElementById('selectHalf1Btn')?.click();
  });
  document.getElementById('statTaggerHalf2Btn')?.addEventListener('click', () => {
    document.getElementById('selectHalf2Btn')?.click();
  });
  const openMapModal = (mode: 'all' | 'turnover', opts?: { tagId?: string; pending?: boolean }) => {
    pitchModalState.isOpen = true;
    pitchModalState.filterMode = mode;
    pitchModalState.periodFilter = 'all';
    pitchModalState.pendingTagId = opts?.pending && opts.tagId ? opts.tagId : null;
    pitchModalState.selectedTagId = !opts?.pending && opts?.tagId ? opts.tagId : null;
    renderMatchStatTaggerView(ctx);
  };

  document.getElementById('statTaggerViewMapBtn')?.addEventListener('click', () => {
    openMapModal('all');
  });
  document.getElementById('openTurnoverMapBtn')?.addEventListener('click', () => {
    openMapModal('turnover');
  });

  const commitStatTagsUpdate = (nextTags: MatchStatTag[], immediate = false) => {
    ctx.setGameMatchStatTags(nextTags);
    const syncRes = ctx.syncLiveGameStatsToSavedGames?.({ createIfMissing: true, markClean: false });
    ctx.markGameDirty(!syncRes?.saved);
    ctx.persistCurrentTeamState(immediate ? { immediate: true } : undefined);
    renderMatchStatTaggerView(ctx);
  };

  const removeTagById = (tagId: string, toastMsg: string) => {
    const target = tags.find(t => t.id === tagId);
    const next = tags.filter(t => t.id !== tagId);
    if (pitchModalState.pendingTagId === tagId) pitchModalState.pendingTagId = null;
    if (pitchModalState.selectedTagId === tagId) pitchModalState.selectedTagId = null;
    if (target?.category === GOAL_FOR_CAT) adjustScoreboardInput('gameGoalsForInput', -1);
    if (target?.category === GOAL_AGAINST_CAT) adjustScoreboardInput('gameGoalsAgainstInput', -1);
    commitStatTagsUpdate(next);
    ctx.showToast(toastMsg);
  };

  syncStatPitchPopupModal(tags, pitchModalState, {
    onClose: () => {
      pitchModalState.isOpen = false;
      pitchModalState.pendingTagId = null;
      pitchModalState.selectedTagId = null;
      syncStatPitchPopupModal(tags, pitchModalState, {
        onClose: () => {},
        onAssignTagCoords: () => {},
        onDeleteTag: () => {},
        onUpdateState: () => {}
      });
    },
    onAssignTagCoords: (tagId, coords) => {
      let updatedCat = '';
      const next = tags.map(t => {
        if (t.id !== tagId) return t;
        updatedCat = t.category;
        return { ...t, x: coords.x, y: coords.y, pitchZone: coords.pitchZone };
      });
      pitchModalState.pendingTagId = null;
      pitchModalState.selectedTagId = null;
      pitchModalState.isOpen = false;
      commitStatTagsUpdate(next);
      if (updatedCat) ctx.showToast('Pinned ' + updatedCat + ' (' + coords.pitchZone + ')');
    },
    onDeleteTag: tagId => removeTagById(tagId, 'Removed field event.'),
    onUpdateState: next => {
      Object.assign(pitchModalState, next);
      renderMatchStatTaggerView(ctx);
    }
  });

  container.querySelectorAll<HTMLButtonElement>('.stat-quick-inc-btn').forEach(btn => {
    btn.onclick = () => {
      const cat = btn.getAttribute('data-stat-cat') || '';
      if (!cat) return;
      const liveClockSecs = typeof ctx.getMatchClockSeconds === 'function' ? ctx.getMatchClockSeconds() : ctx.matchClockSeconds;
      const timestamp = captureLiveMatchTimestamp(liveClockSecs, ctx.matchClockInitialSeconds);
      const quality =
        cat === SHOT_ON_TARGET_CAT || cat === 'Foul Won'
          ? 'positive'
          : cat === 'Foul Committed'
            ? 'negative'
            : 'neutral';
      const nextTag: MatchStatTag = {
        id: 'mtag_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        playerName: '',
        category: cat,
        quality,
        minute: timestamp,
        half: ctx.activeHalf,
        createdAt: Date.now()
      };
      if (isPlottableCategory(cat)) {
        pitchModalState.isOpen = true;
        pitchModalState.pendingTagId = nextTag.id;
        pitchModalState.selectedTagId = null;
      }
      commitStatTagsUpdate([...tags, nextTag]);
    };
  });

  container.querySelectorAll<HTMLButtonElement>('.stat-quick-dec-btn').forEach(btn => {
    btn.onclick = () => {
      const cat = btn.getAttribute('data-stat-cat') || '';
      const lastIdx = [...tags].reverse().findIndex(t => t.category === cat);
      if (lastIdx < 0) return;
      const removeIdx = tags.length - 1 - lastIdx;
      const removed = tags[removeIdx];
      if (removed && pitchModalState.pendingTagId === removed.id) pitchModalState.pendingTagId = null;
      if (removed && pitchModalState.selectedTagId === removed.id) pitchModalState.selectedTagId = null;
      const next = tags.filter((_, i) => i !== removeIdx);
      commitStatTagsUpdate(next);
    };
  });

  const inspectTurnoverById = (id: string) => {
    const target = tags.find(t => t.id === id);
    if (!target) return;
    turnoverMobileSheetOpen = false;
    openMapModal('turnover', { tagId: target.id, pending: !hasPitchCoordinates(target) });
  };

  document.getElementById('openTurnoverSheetBtn')?.addEventListener('click', () => {
    turnoverMobileSheetOpen = true;
    syncTurnoverMobileSheet(turnoverLogs, true, {
      onClose: () => {
        turnoverMobileSheetOpen = false;
        syncTurnoverMobileSheet(turnoverLogs, false, { onClose: () => {}, onRemove: () => {} });
      },
      onRemove: id => removeTagById(id, 'Removed turnover.'),
      onInspect: inspectTurnoverById
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.turnover-row-remove-btn').forEach(btn => {
    btn.onclick = e => {
      e.stopPropagation();
      const id = btn.getAttribute('data-tag-id') || '';
      if (id) removeTagById(id, 'Removed turnover.');
    };
  });
  container.querySelectorAll<HTMLElement>('.turnover-log-row[data-tag-id]').forEach(row => {
    row.onclick = () => {
      const id = row.getAttribute('data-tag-id') || '';
      if (id) inspectTurnoverById(id);
    };
  });

  syncTurnoverMobileSheet(turnoverLogs, turnoverMobileSheetOpen, {
    onClose: () => {
      turnoverMobileSheetOpen = false;
      syncTurnoverMobileSheet(turnoverLogs, false, { onClose: () => {}, onRemove: () => {} });
    },
    onRemove: id => removeTagById(id, 'Removed turnover.'),
    onInspect: inspectTurnoverById
  });

  const scorerSel = document.getElementById('statTaggerGoalScorerSelect') as HTMLSelectElement | null;
  const assistSel = document.getElementById('statTaggerGoalAssistSelect') as HTMLSelectElement | null;
  if (scorerSel) scorerSel.onchange = () => { draftScorer = scorerSel.value; };
  if (assistSel) assistSel.onchange = () => { draftAssist = assistSel.value; };

  document.getElementById('statLogGoalForBtn')?.addEventListener('click', () => {
    const scorer = (scorerSel ? scorerSel.value : draftScorer).trim();
    if (!scorer) {
      ctx.showToast('Select which player scored the goal first.');
      return;
    }
    const assist = (assistSel ? assistSel.value : draftAssist).trim();
    if (assist && assist === scorer) {
      ctx.showToast('Assist player cannot be the same as the goal scorer.');
      return;
    }
    const nextGoal: MatchStatTag = {
      id: 'mtag_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      playerName: scorer,
      assistPlayerName: assist || undefined,
      category: GOAL_FOR_CAT,
      quality: 'positive',
      minute: '',
      half: ctx.activeHalf,
      createdAt: Date.now()
    };
    adjustScoreboardInput('gameGoalsForInput', 1);
    draftScorer = '';
    draftAssist = '';
    commitStatTagsUpdate([...tags, nextGoal]);
    ctx.showToast(
      'Logged goal for ' + formatPlayerShortName(scorer) + (assist ? ' (Assist: ' + formatPlayerShortName(assist) + ')' : '')
    );
  });

  document.getElementById('statLogGoalAgainstBtn')?.addEventListener('click', () => {
    const nextGoal: MatchStatTag = {
      id: 'mtag_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      playerName: '',
      category: GOAL_AGAINST_CAT,
      quality: 'negative',
      minute: '',
      half: ctx.activeHalf,
      createdAt: Date.now()
    };
    adjustScoreboardInput('gameGoalsAgainstInput', 1);
    commitStatTagsUpdate([...tags, nextGoal]);
    ctx.showToast('Logged goal against.');
  });

  container.querySelectorAll<HTMLButtonElement>('.stat-tag-remove-btn').forEach(btn => {
    btn.onclick = () => {
      const id = btn.getAttribute('data-tag-id') || '';
      if (id) removeTagById(id, 'Removed goal log.');
    };
  });
}
