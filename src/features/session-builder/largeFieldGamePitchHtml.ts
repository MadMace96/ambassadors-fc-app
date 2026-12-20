import { FORMATIONS } from '../../shared/constants.ts';
import { getPositionFullLabel } from '../../shared/utils/pitchTacticalZones.ts';
import { escapeHtml, formatPlayerFieldDisplayName } from '../../shared/utils/text.ts';
import { getSelectedGameSwapIdx } from '../gameday/pitchInteractions.ts';

export function buildLargeGamePitchHtml(params: {
  tokens: Array<Record<string, any>>;
  formationName: string;
  oppFormation: string;
  showOverlay: boolean;
  playerMetaByName: Map<string, Record<string, any>>;
  activeHalf: number;
  isReadOnly: boolean;
}): string {
  const { tokens, formationName, oppFormation, showOverlay, playerMetaByName, activeHalf, isReadOnly } = params;
  const oppTokensHtml = showOverlay
    ? (FORMATIONS[oppFormation] || FORMATIONS['4-3-3'])
        .map(slot => {
          const mirX = Math.round((100 - Number(slot.x || 50)) * 10) / 10;
          const mirY = Math.round((100 - Number(slot.y || 50)) * 10) / 10;
          return '<div class="opp-pitch-token" style="left:' + mirX + '%;top:' + mirY + '%;">OPP ' + escapeHtml(slot.pos) + '</div>';
        })
        .join('')
    : '';

  return (
    '<div class="tactical-pitch" id="largeGamePitchCanvas">' +
      '<div class="pitch-border"></div>' +
      '<div class="pitch-halfway"></div>' +
      '<div class="pitch-center-circle"></div>' +
      '<div class="pitch-center-spot"></div>' +
      '<div class="pitch-box-top"></div>' +
      '<div class="pitch-six-top"></div>' +
      '<div class="pitch-goal-top"></div>' +
      '<div class="pitch-box-bottom"></div>' +
      '<div class="pitch-six-bottom"></div>' +
      '<div class="pitch-goal-bottom"></div>' +
      '<div class="pitch-shape-badge">' + escapeHtml(formationName) + (showOverlay ? ' vs ' + escapeHtml(oppFormation) : '') + '</div>' +
      oppTokensHtml +
      tokens
        .map((tok, idx) => {
          const hasPlayer = Boolean(tok.playerName && tok.playerName.trim());
          const meta = hasPlayer ? playerMetaByName.get(tok.playerName.trim().toLowerCase()) : null;
          const jNum = meta && meta.jerseyNumber ? meta.jerseyNumber : '';
          const isCallUpTok = Boolean(meta && meta.isCallUp);
          const isLimitedTok = Boolean(meta && meta.fitnessStatus === 'limited');
          const isSwapSel = getSelectedGameSwapIdx(activeHalf) === idx;
          const posLabel = getPositionFullLabel(tok.pos);
          const tokTitle = hasPlayer ? tok.playerName + ' — ' + posLabel + ' (' + tok.pos + ')' : 'Open ' + posLabel + ' (' + tok.pos + ')';
          return (
            '<div class="pitch-token ' + (hasPlayer ? 'team-navy' : 'team-white') + (isSwapSel ? ' is-swap-selected' : '') + '" data-tok-idx="' + idx + '" title="' + escapeHtml(tokTitle) + '" style="left:' + tok.x + '%;top:' + tok.y + '%;">' +
              '<span style="opacity:0.78;font-size:0.66rem;margin-right:4px;">' + escapeHtml(tok.pos) + '</span>' +
              (hasPlayer ? (jNum ? '#' + escapeHtml(jNum) + ' ' : '') + escapeHtml(formatPlayerFieldDisplayName(tok.playerName, meta?.nickname)) : '<span style="font-style:italic;opacity:0.75;">' + (isReadOnly ? 'Open' : 'Drop Player') + '</span>') +
              (isCallUpTok ? ' <span class="callup-badge" style="margin-left:3px;">CALL-UP</span>' : '') +
              (isLimitedTok ? ' <span class="badge badge-amber" style="font-size:0.52rem;padding:0 4px;margin-left:3px;">LIM</span>' : '') +
            '</div>'
          );
        })
        .join('') +
    '</div>'
  );
}
