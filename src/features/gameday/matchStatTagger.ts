import { MATCH_STAT_TAG_CATEGORIES } from '../../shared/constants.ts';
import type { MatchStatTag } from '../../shared/contracts.ts';
import { normalizePlayerAttendanceModel } from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName, getLocalTodayIso } from '../../shared/utils/text.ts';
import { getEligibleGameDayPlayers } from './pitchRenderer.ts';

export interface MatchStatTaggerContext {
  activeTeamName: string;
  activeHalf: number;
  gameLineups: Record<number, Array<Record<string, any>>>;
  gameRosterPlayers: Array<Record<string, any>>;
  rosterPlayers: Array<Record<string, any>>;
  includeTrainOnlyInGame: boolean;
  matchClockSeconds: number;
  matchClockInitialSeconds: number;
  matchClockInterval: ReturnType<typeof setInterval> | null;
  currentUser: { email?: string; displayName?: string } | null;
  getGameMatchStatTags: () => MatchStatTag[];
  setGameMatchStatTags: (next: MatchStatTag[]) => void;
  markGameDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: { immediate?: boolean }) => unknown;
  renderRoster: () => void;
  showToast: (msg: string) => void;
}

const HIGH_LEVERAGE_LABELS = new Set(
  MATCH_STAT_TAG_CATEGORIES.filter(c => c.highLeverage).map(c => c.label.toLowerCase())
);

let draftCategory = MATCH_STAT_TAG_CATEGORIES[0] ? MATCH_STAT_TAG_CATEGORIES[0].label : 'Key Pass';
let draftQuality: MatchStatTag['quality'] = 'positive';
let draftSelectedPlayer = '';

function getQualityMeta(quality: MatchStatTag['quality']): { label: string; pillClass: string; badgeClass: string } {
  if (quality === 'negative') {
    return { label: 'Focus Moment', pillClass: 'stat-quality-negative', badgeClass: 'badge-amber' };
  }
  if (quality === 'neutral') {
    return { label: 'Standard', pillClass: 'stat-quality-neutral', badgeClass: 'badge-navy' };
  }
  return { label: 'Positive', pillClass: 'stat-quality-positive', badgeClass: 'badge-emerald' };
}

function getSuggestedMinute(ctx: MatchStatTaggerContext): string {
  const initial = Number(ctx.matchClockInitialSeconds || 0);
  const current = Number(ctx.matchClockSeconds || 0);
  if (ctx.matchClockInterval || (initial > 0 && current < initial)) {
    const mins = Math.max(1, Math.ceil((initial - current) / 60));
    return mins + "'";
  }
  return '';
}

function syncTagToPlayer360Record(tag: MatchStatTag, ctx: MatchStatTaggerContext): boolean {
  const cleanName = String(tag.playerName || '').trim().toLowerCase();
  if (!cleanName) return false;
  const target = (Array.isArray(ctx.rosterPlayers) ? ctx.rosterPlayers : []).find(
    p => p && String(p.name || '').trim().toLowerCase() === cleanName
  );
  if (!target) return false;

  normalizePlayerAttendanceModel(target);
  if (!Array.isArray(target.feedbackLog)) target.feedbackLog = [];

  const oppEl = document.getElementById('gameOpponentInput') as HTMLInputElement | null;
  const dateEl = document.getElementById('gameDateInput') as HTMLInputElement | null;
  const opponent = (oppEl && oppEl.value ? oppEl.value : '').trim();
  const matchDate = (dateEl && dateEl.value ? dateEl.value : '').trim() || getLocalTodayIso();
  const authorName =
    (ctx.currentUser && (ctx.currentUser.displayName || ctx.currentUser.email)) || 'AFC Coaching Staff';
  const qMeta = getQualityMeta(tag.quality);

  const fbId = 'fb_stat_' + tag.id;
  if (!target.feedbackLog.some((f: Record<string, any>) => f && f.id === fbId)) {
    const contextParts = [tag.category, qMeta.label];
    if (tag.minute) contextParts.push(tag.minute);
    if (tag.half === 1 || tag.half === 2) contextParts.push(tag.half === 2 ? '2nd Half' : '1st Half');
    if (opponent) contextParts.push('vs ' + opponent);
    const formattedNote =
      '[' + contextParts.join(' • ') + ']' + (tag.note ? ' ' + tag.note : '');
    target.feedbackLog.unshift({
      id: fbId,
      date: matchDate,
      author: authorName,
      category: 'Game Evaluation',
      note: formattedNote
    });
  }

  const rawVeo = String(tag.veoUrl || '').trim();
  if (rawVeo && /^https:\/\/app\.veo\.co\/.+/i.test(rawVeo)) {
    if (!Array.isArray(target.veoClips)) target.veoClips = [];
    const veoId = 'veo_stat_' + tag.id;
    if (!target.veoClips.some((c: Record<string, any>) => c && c.id === veoId)) {
      const tacticalCats = new Set(['Key Pass', 'High-Leverage Action', 'Transition Recovery', 'Set-Piece Impact']);
      target.veoClips.unshift({
        id: veoId,
        title: tag.category + (opponent ? ' vs ' + opponent : '') + (tag.minute ? ' (' + tag.minute + ')' : ''),
        category: tacticalCats.has(tag.category) ? 'tactical' : 'technical',
        subSkillTag: tag.category,
        phase:
          tag.category === 'Tackle / Duel Won'
            ? 'defending'
            : tag.category === 'Transition Recovery'
              ? 'transition'
              : 'attacking',
        clipType: tag.quality === 'negative' ? 'current_baseline' : 'target_benchmark',
        veoUrl: rawVeo,
        matchDate,
        coachingCue: tag.note || qMeta.label + ' match moment (' + tag.category + ')',
        linkedWindowId: null,
        addedByName: authorName,
        createdAt: Date.now()
      });
    }
  }

  target.updatedAt = Date.now();
  tag.syncedTo360 = true;
  return true;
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

  const allValidNames = new Set(eligible.map(ep => String(ep.name || '').trim()));
  if (!draftSelectedPlayer || !allValidNames.has(draftSelectedPlayer)) {
    draftSelectedPlayer =
      (onPitchOrder[0] && onPitchOrder[0].name) || (benchOptions[0] && String(benchOptions[0].name)) || '';
  }

  const tags = Array.isArray(ctx.getGameMatchStatTags()) ? ctx.getGameMatchStatTags() : [];
  const totalCount = tags.length;
  const positiveCount = tags.filter(t => t.quality === 'positive').length;
  const highLeverageCount = tags.filter(
    t => HIGH_LEVERAGE_LABELS.has(String(t.category || '').toLowerCase()) || String(t.category || '').toLowerCase().includes('high-leverage')
  ).length;
  const positivePct = totalCount > 0 ? Math.round((positiveCount / totalCount) * 100) : 0;
  const unsyncedTags = tags.filter(t => !t.syncedTo360);
  const syncedCount = totalCount - unsyncedTags.length;

  const sampleStatusLabel =
    totalCount === 0
      ? 'No Tags Yet'
      : totalCount < 5
        ? 'Low Sample (<5 tags)'
        : 'Sample Sufficient (5+ tags)';
  const sampleStatusBadgeClass =
    totalCount === 0 ? 'badge-navy' : totalCount < 5 ? 'badge-amber' : 'badge-emerald';

  const playerRollupMap = new Map<string, { name: string; total: number; positive: number }>();
  tags.forEach(t => {
    const key = String(t.playerName || '').trim();
    if (!key) return;
    const rec = playerRollupMap.get(key) || { name: key, total: 0, positive: 0 };
    rec.total += 1;
    if (t.quality === 'positive') rec.positive += 1;
    playerRollupMap.set(key, rec);
  });
  const playerRollup = Array.from(playerRollupMap.values())
    .sort((a, b) => b.total - a.total || b.positive - a.positive)
    .slice(0, 6);

  const halfLabel = ctx.activeHalf === 2 ? '2nd Half' : '1st Half';
  const suggestedMinute = getSuggestedMinute(ctx);

  const playerSelectHtml =
    eligible.length === 0
      ? '<option value="">No eligible matchday players loaded</option>'
      : (onPitchOrder.length > 0
          ? '<optgroup label="On Pitch — ' + halfLabel + '">' +
            onPitchOrder
              .map(
                p =>
                  '<option value="' +
                  escapeHtml(p.name) +
                  '"' +
                  (draftSelectedPlayer === p.name ? ' selected' : '') +
                  '>' +
                  escapeHtml(formatPlayerShortName(p.name) + (p.pos ? ' (' + p.pos + ')' : '')) +
                  '</option>'
              )
              .join('') +
            '</optgroup>'
          : '') +
        (benchOptions.length > 0
          ? '<optgroup label="Available Squad / Bench">' +
            benchOptions
              .map(
                p =>
                  '<option value="' +
                  escapeHtml(p.name) +
                  '"' +
                  (draftSelectedPlayer === p.name ? ' selected' : '') +
                  '>' +
                  escapeHtml(formatPlayerShortName(p.name) + (p.trainOnly ? ' [Train Only]' : '')) +
                  '</option>'
              )
              .join('') +
            '</optgroup>'
          : '');

  const orderedTags = [...tags].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  container.innerHTML =
    '<div class="card stat-tagger-card">' +
      '<div class="card-header">' +
        '<div>' +
          '<h3 style="margin:0;font-size:0.95rem;font-weight:800;color:#0A2647;">Live Match Stat Tagging &amp; 360&deg; Sync</h3>' +
          '<p style="margin:2px 0 0;font-size:0.74rem;color:#64748b;">Tag match actions by player &amp; quality during play, weigh sample size vs quality, and push moments directly into Player 360&deg;.</p>' +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
          '<span class="badge ' + sampleStatusBadgeClass + '">' + escapeHtml(sampleStatusLabel) + '</span>' +
          (unsyncedTags.length > 0
            ? '<button type="button" id="statTaggerPushAllBtn" class="btn btn-emerald btn-sm">Push All Unsynced (' + unsyncedTags.length + ')</button>'
            : '') +
        '</div>' +
      '</div>' +
      '<div class="card-body" style="display:flex;flex-direction:column;gap:12px;">' +
        '<div class="stat-tagger-Metrics" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;">' +
          '<div class="stat-tagger-metric-box">' +
            '<div class="stat-tagger-metric-label">Total Tags</div>' +
            '<div class="stat-tagger-metric-val">' + totalCount + '</div>' +
          '</div>' +
          '<div class="stat-tagger-metric-box">' +
            '<div class="stat-tagger-metric-label">Positive Share</div>' +
            '<div class="stat-tagger-metric-val">' + (totalCount > 0 ? positivePct + '%' : '—') + '</div>' +
          '</div>' +
          '<div class="stat-tagger-metric-box">' +
            '<div class="stat-tagger-metric-label">High-Leverage</div>' +
            '<div class="stat-tagger-metric-val">' + highLeverageCount + '</div>' +
          '</div>' +
          '<div class="stat-tagger-metric-box">' +
            '<div class="stat-tagger-metric-label">Synced to 360&deg;</div>' +
            '<div class="stat-tagger-metric-val">' + syncedCount + ' / ' + totalCount + '</div>' +
          '</div>' +
        '</div>' +

        (playerRollup.length > 0
          ? '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
              '<span style="font-size:0.7rem;font-weight:800;color:#64748b;text-transform:uppercase;letter-spacing:0.03em;">Player Load:</span>' +
              playerRollup
                .map(
                  r =>
                    '<span class="tag-chip stat-tagger-rollup-chip" style="font-variant-numeric:tabular-nums;">' +
                      escapeHtml(formatPlayerShortName(r.name)) +
                      ' &bull; ' +
                      r.total +
                      ' (' +
                      r.positive +
                      '+)' +
                    '</span>'
                )
                .join('') +
            '</div>'
          : '') +

        '<div class="stat-tagger-composer">' +
          '<div style="display:grid;grid-template-columns:minmax(180px,1.2fr) minmax(88px,0.5fr) minmax(170px,1.3fr);gap:8px;align-items:end;">' +
            '<div>' +
              '<label class="label" for="statTaggerPlayerSelect">Player (' + halfLabel + ')</label>' +
              '<select id="statTaggerPlayerSelect" class="select">' + playerSelectHtml + '</select>' +
            '</div>' +
            '<div>' +
              '<label class="label" for="statTaggerMinuteInput">Minute</label>' +
              '<input id="statTaggerMinuteInput" type="text" class="input" placeholder="e.g. 24\'" value="' + escapeHtml(suggestedMinute) + '">' +
            '</div>' +
            '<div>' +
              '<label class="label" for="statTaggerNoteInput">Coaching Note (Optional)</label>' +
              '<input id="statTaggerNoteInput" type="text" class="input" placeholder="e.g. Broke line on half-turn">' +
            '</div>' +
          '</div>' +

          '<div style="margin-top:9px;">' +
            '<div style="font-size:0.69rem;font-weight:800;text-transform:uppercase;color:#64748b;margin-bottom:4px;">Action Category</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:5px;">' +
              MATCH_STAT_TAG_CATEGORIES.map(
                c =>
                  '<button type="button" class="stat-tagger-chip' +
                  (draftCategory === c.label ? ' active' : '') +
                  '" data-stat-cat="' +
                  escapeHtml(c.label) +
                  '">' +
                  escapeHtml(c.label) +
                  '</button>'
              ).join('') +
            '</div>' +
          '</div>' +

          '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:9px;">' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;">' +
              '<span style="font-size:0.69rem;font-weight:800;text-transform:uppercase;color:#64748b;margin-right:2px;">Quality:</span>' +
              (['positive', 'neutral', 'negative'] as Array<MatchStatTag['quality']>)
                .map(q => {
                  const qm = getQualityMeta(q);
                  return (
                    '<button type="button" class="stat-tagger-chip stat-tagger-quality-btn ' +
                    qm.pillClass +
                    (draftQuality === q ? ' active' : '') +
                    '" data-stat-quality="' +
                    q +
                    '">' +
                    qm.label +
                    '</button>'
                  );
                })
                .join('') +
            '</div>' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;flex:1;min-width:210px;justify-content:flex-end;">' +
              '<input id="statTaggerVeoInput" type="url" class="input" placeholder="Optional https://app.veo.co/... highlight" style="max-width:250px;font-size:0.75rem;padding:6px 9px;">' +
              '<button type="button" id="statTaggerLogBtn" class="btn btn-primary btn-sm"' +
              (eligible.length === 0 ? ' disabled' : '') +
              '>+ Log Match Tag</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div id="statTaggerLoggedList" style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow-y:auto;">' +
          (orderedTags.length === 0
            ? '<div style="font-size:0.78rem;color:#64748b;padding:12px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;">No match tags logged yet. Pick an on-pitch player, tap a category &amp; quality above, and press Log Match Tag.</div>'
            : orderedTags
                .map(t => {
                  const qm = getQualityMeta(t.quality);
                  return (
                    '<div class="stat-tagger-log-row">' +
                      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;flex:1;">' +
                        '<strong style="font-size:0.82rem;color:#0A2647;" title="' + escapeHtml(t.playerName) + '">' + escapeHtml(formatPlayerShortName(t.playerName)) + '</strong>' +
                        '<span class="badge badge-navy">' + escapeHtml(t.category) + '</span>' +
                        '<span class="badge ' + qm.badgeClass + '">' + qm.label + '</span>' +
                        (t.minute ? '<span style="font-size:0.72rem;font-weight:800;color:#475569;font-variant-numeric:tabular-nums;">' + escapeHtml(t.minute) + '</span>' : '') +
                        (t.half ? '<span style="font-size:0.68rem;color:#64748b;">(' + (t.half === 2 ? '2H' : '1H') + ')</span>' : '') +
                        (t.veoUrl ? '<span class="badge badge-emerald" title="' + escapeHtml(t.veoUrl) + '">Veo Clip</span>' : '') +
                        (t.note ? '<span style="font-size:0.75rem;color:#334155;">— ' + escapeHtml(t.note) + '</span>' : '') +
                      '</div>' +
                      '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">' +
                        (t.syncedTo360
                          ? '<span class="badge badge-emerald">&#10003; In 360&deg;</span>'
                          : '<button type="button" class="btn btn-outline btn-sm stat-tag-push-btn" data-tag-id="' + escapeHtml(t.id) + '" style="font-size:0.7rem;padding:3px 8px;">Push to 360&deg;</button>') +
                        '<button type="button" class="stat-tag-remove-btn" data-tag-id="' + escapeHtml(t.id) + '" title="Remove match tag" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:1rem;cursor:pointer;padding:0 4px;">&times;</button>' +
                      '</div>' +
                    '</div>'
                  );
                })
                .join('')) +
        '</div>' +
      '</div>' +
    '</div>';

  const playerSel = document.getElementById('statTaggerPlayerSelect') as HTMLSelectElement | null;
  if (playerSel) {
    playerSel.onchange = () => {
      draftSelectedPlayer = playerSel.value;
    };
  }

  container.querySelectorAll('.stat-tagger-chip[data-stat-cat]').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      draftCategory = btn.getAttribute('data-stat-cat') || draftCategory;
      container.querySelectorAll('.stat-tagger-chip[data-stat-cat]').forEach(el => {
        el.classList.toggle('active', el === btn);
      });
    };
  });

  container.querySelectorAll('.stat-tagger-quality-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const q = btn.getAttribute('data-stat-quality');
      draftQuality = q === 'negative' || q === 'neutral' ? q : 'positive';
      container.querySelectorAll('.stat-tagger-quality-btn').forEach(el => {
        el.classList.toggle('active', el === btn);
      });
    };
  });

  const logBtn = document.getElementById('statTaggerLogBtn') as HTMLButtonElement | null;
  if (logBtn) {
    logBtn.onclick = () => {
      const pName = (playerSel ? playerSel.value : draftSelectedPlayer).trim();
      if (!pName) {
        ctx.showToast('Select an eligible player first.');
        return;
      }
      const minInp = document.getElementById('statTaggerMinuteInput') as HTMLInputElement | null;
      const noteInp = document.getElementById('statTaggerNoteInput') as HTMLInputElement | null;
      const veoInp = document.getElementById('statTaggerVeoInput') as HTMLInputElement | null;
      const rawVeo = (veoInp ? veoInp.value : '').trim();
      if (rawVeo && !/^https:\/\/app\.veo\.co\/.+/i.test(rawVeo)) {
        ctx.showToast('Optional Veo highlight URL must start with https://app.veo.co/');
        return;
      }

      const rawMin = (minInp ? minInp.value : '').trim();
      const formattedMin = rawMin && /^\d+$/.test(rawMin) ? rawMin + "'" : rawMin;
      const nextTag: MatchStatTag = {
        id: 'mtag_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        playerName: pName,
        category: draftCategory,
        quality: draftQuality,
        minute: formattedMin,
        half: ctx.activeHalf,
        note: (noteInp ? noteInp.value : '').trim() || undefined,
        veoUrl: rawVeo || undefined,
        syncedTo360: false,
        createdAt: Date.now()
      };

      const nextList = [...tags, nextTag];
      ctx.setGameMatchStatTags(nextList);
      draftSelectedPlayer = pName;
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      renderMatchStatTaggerView(ctx);
      ctx.showToast(
        'Logged ' + nextTag.category + ' (' + getQualityMeta(nextTag.quality).label + ') for ' + formatPlayerShortName(pName)
      );
    };
  }

  container.querySelectorAll('.stat-tag-push-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const id = btn.getAttribute('data-tag-id');
      const targetTag = tags.find(t => t.id === id);
      if (!targetTag) return;
      const ok = syncTagToPlayer360Record(targetTag, ctx);
      if (!ok) {
        ctx.showToast('Could not locate ' + formatPlayerShortName(targetTag.playerName) + ' on the team Master Roster.');
        return;
      }
      ctx.setGameMatchStatTags([...tags]);
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderRoster();
      renderMatchStatTaggerView(ctx);
      ctx.showToast('Pushed ' + targetTag.category + ' to ' + formatPlayerShortName(targetTag.playerName) + ' 360° profile!');
    };
  });

  const pushAllBtn = document.getElementById('statTaggerPushAllBtn') as HTMLButtonElement | null;
  if (pushAllBtn) {
    pushAllBtn.onclick = () => {
      let pushed = 0;
      tags.forEach(t => {
        if (!t.syncedTo360 && syncTagToPlayer360Record(t, ctx)) {
          pushed += 1;
        }
      });
      if (pushed === 0) {
        ctx.showToast('No matching roster players found for unsynced tags.');
        return;
      }
      ctx.setGameMatchStatTags([...tags]);
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderRoster();
      renderMatchStatTaggerView(ctx);
      ctx.showToast('Synced ' + pushed + ' match stat tag' + (pushed === 1 ? '' : 's') + ' to Player 360° profiles!');
    };
  }

  container.querySelectorAll('.stat-tag-remove-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const id = btn.getAttribute('data-tag-id');
      const next = tags.filter(t => t.id !== id);
      ctx.setGameMatchStatTags(next);
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      renderMatchStatTaggerView(ctx);
      ctx.showToast('Removed match stat tag.');
    };
  });
}
