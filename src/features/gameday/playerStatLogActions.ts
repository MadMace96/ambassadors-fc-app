import type { MatchStatTag } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import {
  CORNER_CAT,
  GK_SAVE_CAT,
  GOAL_AGAINST_CAT,
  GOAL_FOR_CAT,
  SHOT_CAT
} from '../roster/playerMatchStats.ts';

export function isPlayerLoggedEvent(tag: MatchStatTag): boolean {
  if (!tag || !tag.category) return false;
  if (tag.category === GOAL_FOR_CAT || tag.category === GOAL_AGAINST_CAT) return true;
  if (tag.category === GK_SAVE_CAT) return true;
  if ((tag.category === SHOT_CAT || tag.category === CORNER_CAT) && String(tag.playerName || '').trim()) {
    return true;
  }
  return false;
}

export function renderPlayerLoggedEventsListHtml(eventLogs: MatchStatTag[]): string {
  if (eventLogs.length === 0) {
    return (
      '<div style="font-size:0.78rem;color:#64748b;padding:10px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;">' +
        'No player events logged yet. Pick a player above to log a Goal, Assist, GK Save, Shot, or Corner.' +
      '</div>'
    );
  }
  return eventLogs
    .map(ev => {
      const halfTag = ev.half ? '<span style="font-size:0.68rem;color:#64748b;">(' + (ev.half === 2 ? '2H' : '1H') + ')</span>' : '';
      let badgeCls = 'badge-navy';
      let badgeText = ev.category;
      let bodyHtml = '';

      if (ev.category === GOAL_FOR_CAT) {
        badgeCls = 'badge-emerald';
        badgeText = 'Goal';
        bodyHtml =
          '<strong style="font-size:0.82rem;">' + escapeHtml(formatPlayerShortName(ev.playerName || 'AFC')) + '</strong>' +
          (ev.assistPlayerName
            ? '<span style="font-size:0.76rem;opacity:0.82;font-weight:700;">&bull; Assist: ' + escapeHtml(formatPlayerShortName(ev.assistPlayerName)) + '</span>'
            : '');
      } else if (ev.category === GOAL_AGAINST_CAT) {
        badgeCls = 'badge-amber';
        badgeText = 'Goal Opp';
        bodyHtml = '<span style="font-size:0.78rem;opacity:0.82;font-weight:700;">Opponent Goal</span>';
      } else if (ev.category === GK_SAVE_CAT) {
        badgeCls = 'badge-navy';
        badgeText = 'GK Save';
        bodyHtml = '<strong style="font-size:0.82rem;">' + escapeHtml(formatPlayerShortName(ev.playerName || 'GK')) + '</strong>';
      } else if (ev.category === SHOT_CAT) {
        badgeCls = 'badge-amber';
        badgeText = 'Shot';
        bodyHtml = '<strong style="font-size:0.82rem;">' + escapeHtml(formatPlayerShortName(ev.playerName || '')) + '</strong>';
      } else if (ev.category === CORNER_CAT) {
        badgeCls = 'badge-navy';
        badgeText = 'Corner';
        bodyHtml = '<strong style="font-size:0.82rem;">' + escapeHtml(formatPlayerShortName(ev.playerName || '')) + '</strong>';
      }

      return (
        '<div class="stat-tagger-log-row">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;flex:1;">' +
            '<span class="badge ' + badgeCls + '">' + escapeHtml(badgeText) + '</span>' +
            bodyHtml +
            halfTag +
          '</div>' +
          '<button type="button" class="stat-tag-remove-btn" data-tag-id="' + escapeHtml(ev.id) + '" title="Remove event" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:1rem;cursor:pointer;padding:0 4px;">&times;</button>' +
        '</div>'
      );
    })
    .join('');
}

export function renderPlayerEventComposerHtml(
  eligibleCount: number,
  playerOptionsHtml: string,
  assistOptionsHtml: string,
  goalsForCount: number,
  goalsAgainstCount: number,
  savesCount: number
): string {
  const dis = eligibleCount === 0 ? ' disabled' : '';
  return (
    '<div class="stat-tagger-composer">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:9px;">' +
        '<div class="stat-tagger-metric-val" style="margin-top:0;font-size:0.86rem;">Log Player Stats &amp; Goals</div>' +
        '<div class="stat-tagger-metric-label" style="font-size:0.74rem;text-transform:none;">AFC ' + goalsForCount + ' - ' + goalsAgainstCount + ' OPP' + (savesCount > 0 ? ' &bull; ' + savesCount + ' SV' : '') + '</div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;align-items:end;">' +
        '<div>' +
          '<label class="label" for="statTaggerGoalScorerSelect">Player</label>' +
          '<select id="statTaggerGoalScorerSelect" class="select">' + playerOptionsHtml + '</select>' +
        '</div>' +
        '<div>' +
          '<label class="label" for="statTaggerGoalAssistSelect">Assist (for Goal)</label>' +
          '<select id="statTaggerGoalAssistSelect" class="select">' + assistOptionsHtml + '</select>' +
        '</div>' +
        '<div class="stat-tagger-player-btn-row" style="grid-column:1 / -1;">' +
          '<button type="button" id="statLogGoalForBtn" class="btn btn-emerald btn-sm"' + dis + '>+ Goal</button>' +
          '<button type="button" id="statLogGkSaveBtn" class="btn btn-sm stat-tagger-gk-btn"' + dis + '>+ GK Save</button>' +
          '<button type="button" id="statLogShotBtn" class="btn btn-outline btn-sm"' + dis + '>+ Shot</button>' +
          '<button type="button" id="statLogCornerBtn" class="btn btn-outline btn-sm"' + dis + '>+ Corner</button>' +
          '<button type="button" id="statLogGoalAgainstBtn" class="btn btn-outline btn-sm" style="border-color:#ef4444;color:#dc2626;">+ Goal OPP</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}
