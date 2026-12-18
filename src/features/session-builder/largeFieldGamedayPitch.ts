import { FORMATIONS } from '../../shared/constants.ts';
import { getPositionFullLabel, inferPositionFromPitchCoords } from '../../shared/utils/pitchTacticalZones.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { bindMatchNoteTriggers, countNotesForPlayer, renderPlayerNoteBadgeHtml } from '../gameday/matchNotes.ts';
import { bindPlayerHoldGesture, openPlayerHoldActionMenu } from '../gameday/playerHoldMenu.ts';
import {
  clearSelectedGameSwap,
  getSelectedGameSwapIdx,
  placeGameDayBenchPlayer,
  setSelectedGameSwap,
  toastGamePlacementResult
} from '../gameday/pitchInteractions.ts';
import { isGameDayReadOnly } from '../gameday/gamedayBannerUi.ts';
import { formatPlayingTime, type LivePlayerMinutesSummary } from '../gameday/playerMinutes.ts';
import type { LargeFieldModalContext } from './largeFieldModal.ts';

export function renderAndBindLargeGamePitch(params: {
  ctx: LargeFieldModalContext;
  pitchStage: HTMLElement | null;
  tokens: Array<Record<string, any>>;
  formationName: string;
  oppFormation: string;
  showOverlay: boolean;
  playerMetaByName: Map<string, Record<string, any>>;
  liveMins?: LivePlayerMinutesSummary | null;
  syncUnderlyingBoard: () => void;
  render: () => void;
}): void {
  const { ctx, pitchStage, tokens, formationName, oppFormation, showOverlay, playerMetaByName, liveMins, syncUnderlyingBoard, render } = params;
  const isReadOnly = isGameDayReadOnly();
  const activeHalf = ctx.getActiveHalf();
  const renderMinsBadge = (rawName: string) => {
    const key = String(rawName || '').trim().toLowerCase();
    if (!key) return '';
    const secs = liveMins?.secondsByKey.get(key) || 0;
    const visStyle = liveMins?.hasClockOrSubs ? '' : ' style="display:none;"';
    return '<span class="player-mins-badge" data-player-mins-badge="' + escapeHtml(key) + '"' + visStyle + '>' + formatPlayingTime(secs) + '</span>';
  };

  const oppTokensHtml = showOverlay
    ? (FORMATIONS[oppFormation] || FORMATIONS['4-3-3'])
        .map(slot => {
          const mirX = Math.round((100 - Number(slot.x || 50)) * 10) / 10;
          const mirY = Math.round((100 - Number(slot.y || 50)) * 10) / 10;
          return '<div class="opp-pitch-token" style="left:' + mirX + '%;top:' + mirY + '%;">OPP ' + escapeHtml(slot.pos) + '</div>';
        })
        .join('')
    : '';

  if (pitchStage) {
    pitchStage.innerHTML =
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
                (hasPlayer ? (jNum ? '#' + escapeHtml(jNum) + ' ' : '') + escapeHtml(formatPlayerShortName(tok.playerName)) + renderMinsBadge(tok.playerName) + renderPlayerNoteBadgeHtml(tok.playerName, typeof ctx.getGameMatchNotes === 'function' ? ctx.getGameMatchNotes() : [], tok.pos) : '<span style="font-style:italic;opacity:0.75;">' + (isReadOnly ? 'Open' : 'Drop Player') + '</span>') +
                (isCallUpTok ? ' <span class="callup-badge" style="margin-left:3px;">CALL-UP</span>' : '') +
                (isLimitedTok ? ' <span class="badge badge-amber" style="font-size:0.52rem;padding:0 4px;margin-left:3px;">LIM</span>' : '') +
              '</div>'
            );
          })
          .join('') +
      '</div>';
  }

  const pitch = document.getElementById('largeGamePitchCanvas');
  bindMatchNoteTriggers(pitch, (pName, pos) => ctx.onOpenMatchNote?.(pName, pos));
  bindPlayerHoldGesture(
    pitch,
    '.pitch-token[data-tok-idx]',
    el => {
      const tok = tokens[parseInt(el.getAttribute('data-tok-idx') || '-1', 10)];
      return tok && tok.playerName ? { playerName: tok.playerName, position: tok.pos } : null;
    },
    meta =>
      openPlayerHoldActionMenu({
        playerName: meta.playerName,
        position: meta.position,
        noteCount: countNotesForPlayer(meta.playerName, typeof ctx.getGameMatchNotes === 'function' ? ctx.getGameMatchNotes() : []),
        onMakeNote: () => ctx.onOpenMatchNote?.(meta.playerName, meta.position),
        onOpenProfile: () => ctx.onOpenPlayerProfile?.(meta.playerName)
      })
  );
  if (!pitch || isReadOnly) return;

  pitch.addEventListener('click', e => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('.pitch-token')) return;
    const swapIdx = getSelectedGameSwapIdx(activeHalf);
    if (swapIdx === null || !tokens[swapIdx]) return;
    const rect = pitch.getBoundingClientRect();
    const pctX = Math.round(Math.max(6, Math.min(94, (((e as MouseEvent).clientX - rect.left) / rect.width) * 100)) * 10) / 10;
    const pctY = Math.round(Math.max(5, Math.min(95, (((e as MouseEvent).clientY - rect.top) / rect.height) * 100)) * 10) / 10;
    const prevPos = tokens[swapIdx].pos;
    const zone = inferPositionFromPitchCoords(pctX, pctY);
    tokens[swapIdx].x = pctX;
    tokens[swapIdx].y = pctY;
    tokens[swapIdx].pos = zone.pos;
    const movedName = tokens[swapIdx].playerName || '';
    clearSelectedGameSwap();
    const loggedPos = movedName && prevPos !== zone.pos && typeof ctx.onLiveSubEvent === 'function' ? ctx.onLiveSubEvent({ kind: 'pos', off: movedName, offPos: prevPos, on: movedName, onPos: zone.pos }) : false;
    ctx.markGameDirty(true);
    syncUnderlyingBoard();
    render();
    if (movedName && !loggedPos) ctx.showToast('Moved ' + formatPlayerShortName(movedName) + ' to ' + zone.label + ' (' + zone.pos + ')');
  });

  pitch.addEventListener('dragover', e => {
    e.preventDefault();
    pitch.classList.add('drag-over-pitch');
  });
  pitch.addEventListener('dragleave', e => {
    if (!pitch.contains((e as DragEvent).relatedTarget as Node | null)) pitch.classList.remove('drag-over-pitch');
  });
  pitch.addEventListener('drop', e => {
    e.preventDefault();
    pitch.classList.remove('drag-over-pitch');
    const de = e as DragEvent;
    if (de.target && (de.target as HTMLElement).closest('.pitch-token')) return;
    const droppedPlayer = de.dataTransfer ? de.dataTransfer.getData('text/plain') : '';
    if (!droppedPlayer) return;
    clearSelectedGameSwap();
    const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === droppedPlayer.trim().toLowerCase());
    const rect = pitch.getBoundingClientRect();
    const pctX = Math.round(Math.max(6, Math.min(94, ((de.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
    const pctY = Math.round(Math.max(5, Math.min(95, ((de.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
    const meta = playerMetaByName.get(droppedPlayer.trim().toLowerCase());
    const res = placeGameDayBenchPlayer({
      tokens,
      playerName: droppedPlayer,
      dropCoords: { x: pctX, y: pctY },
      playerPositions: Array.isArray(meta?.positions) ? meta.positions : [],
      formationName,
      activeHalf
    });
    const subLogged = !wasOnPitch && typeof ctx.onLiveSubEvent === 'function' ? ctx.onLiveSubEvent({ on: droppedPlayer, onPos: res?.zoneInfo?.pos }) : false;
    ctx.markGameDirty(true);
    syncUnderlyingBoard();
    render();
    if (!subLogged) toastGamePlacementResult(droppedPlayer, res, ctx.showToast);
  });

  pitch.querySelectorAll('.pitch-token').forEach(node => {
    const el = node as HTMLElement;
    const idx = parseInt(el.getAttribute('data-tok-idx') || '0', 10);
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let origX = Number(tokens[idx]?.x ?? 50);
    let origY = Number(tokens[idx]?.y ?? 50);

    el.addEventListener('dragover', e => {
      e.preventDefault();
      e.stopPropagation();
      el.style.transform = 'translate(-50%, -50%) scale(1.12)';
      el.style.boxShadow = '0 0 0 4px #38bdf8, 0 6px 14px rgba(0,0,0,0.4)';
    });
    el.addEventListener('dragleave', () => {
      el.style.transform = 'translate(-50%, -50%)';
      el.style.boxShadow = '';
    });
    el.addEventListener('drop', e => {
      e.preventDefault();
      e.stopPropagation();
      pitch.classList.remove('drag-over-pitch');
      el.style.transform = 'translate(-50%, -50%)';
      el.style.boxShadow = '';
      const droppedPlayer = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
      if (droppedPlayer && tokens[idx]) {
        clearSelectedGameSwap();
        const prevOff = (tokens[idx].playerName || '').trim();
        const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === droppedPlayer.trim().toLowerCase());
        tokens.forEach(t => {
          if (t.playerName === droppedPlayer) t.playerName = '';
        });
        tokens[idx].playerName = droppedPlayer;
        const subLogged =
          !wasOnPitch && typeof ctx.onLiveSubEvent === 'function'
            ? ctx.onLiveSubEvent({ off: prevOff && prevOff !== droppedPlayer ? prevOff : undefined, offPos: tokens[idx].pos, on: droppedPlayer, onPos: tokens[idx].pos })
            : false;
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
        if (!subLogged) {
          ctx.showToast('Assigned ' + formatPlayerShortName(droppedPlayer) + ' to ' + getPositionFullLabel(tokens[idx].pos) + ' (' + tokens[idx].pos + ')');
        }
      }
    });

    const onPointerMove = (e: MouseEvent | TouchEvent) => {
      if (!dragging || !tokens[idx]) return;
      const pt = 'touches' in e && e.touches.length ? e.touches[0] : (e as MouseEvent);
      if (Math.hypot(pt.clientX - startX, pt.clientY - startY) > 4) moved = true;
      const rect = pitch.getBoundingClientRect();
      const pctX = Math.max(6, Math.min(94, ((pt.clientX - rect.left) / rect.width) * 100));
      const pctY = Math.max(5, Math.min(95, ((pt.clientY - rect.top) / rect.height) * 100));
      tokens[idx].x = Math.round(pctX * 10) / 10;
      tokens[idx].y = Math.round(pctY * 10) / 10;
      el.style.left = tokens[idx].x + '%';
      el.style.top = tokens[idx].y + '%';
    };

    const finishDrag = (dropClient?: { x: number; y: number }) => {
      if (!dragging) return;
      dragging = false;
      el.style.zIndex = '10';
      const curTok = tokens[idx];
      if (!curTok) return;
      if (moved) {
        clearSelectedGameSwap();
        const elUnder = dropClient ? document.elementFromPoint(dropClient.x, dropClient.y) : null;
        if (elUnder && elUnder.closest('.scrimmage-large-sidebar') && curTok.playerName) {
          const removed = curTok.playerName.trim();
          const prevPos = curTok.pos;
          curTok.playerName = '';
          const subLogged = typeof ctx.onLiveSubEvent === 'function' ? ctx.onLiveSubEvent({ off: removed, offPos: prevPos }) : false;
          ctx.markGameDirty(true);
          syncUnderlyingBoard();
          render();
          if (!subLogged) ctx.showToast('Moved ' + formatPlayerShortName(removed) + ' to Bench');
          return;
        }
        let swapTargetIdx = -1;
        let closestDist = 6.2;
        tokens.forEach((other, oIdx) => {
          if (oIdx === idx) return;
          const d = Math.hypot(Number(other.x) - Number(curTok.x), Number(other.y) - Number(curTok.y));
          if (d < closestDist) {
            closestDist = d;
            swapTargetIdx = oIdx;
          }
        });
        if (swapTargetIdx >= 0 && tokens[swapTargetIdx]) {
          curTok.x = origX;
          curTok.y = origY;
          const pA = (curTok.playerName || '').trim();
          const pB = (tokens[swapTargetIdx].playerName || '').trim();
          if (pA || pB) {
            const posA = curTok.pos;
            const posB = tokens[swapTargetIdx].pos;
            curTok.playerName = pB;
            tokens[swapTargetIdx].playerName = pA;
            if (posA !== posB && typeof ctx.onLiveSubEvent === 'function') {
              if (pA) ctx.onLiveSubEvent({ kind: 'pos', off: pA, offPos: posA, on: pA, onPos: posB });
              if (pB) ctx.onLiveSubEvent({ kind: 'pos', off: pB, offPos: posB, on: pB, onPos: posA });
            }
            ctx.markGameDirty(true);
            syncUnderlyingBoard();
            render();
            if (pA && pB) ctx.showToast('Swapped ' + formatPlayerShortName(pA) + ' & ' + formatPlayerShortName(pB));
            else ctx.showToast('Moved ' + formatPlayerShortName(pA || pB) + ' to ' + getPositionFullLabel(posB));
            return;
          }
        }
        const prevPos = curTok.pos;
        const zone = inferPositionFromPitchCoords(curTok.x, curTok.y);
        curTok.pos = zone.pos;
        const loggedPos = curTok.playerName && prevPos !== zone.pos && typeof ctx.onLiveSubEvent === 'function' ? ctx.onLiveSubEvent({ kind: 'pos', off: curTok.playerName, offPos: prevPos, on: curTok.playerName, onPos: zone.pos }) : false;
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
        if (curTok.playerName && !loggedPos) {
          ctx.showToast('Moved ' + formatPlayerShortName(curTok.playerName) + ' to ' + zone.label + ' (' + zone.pos + ')');
        }
      } else {
        const swapIdx = getSelectedGameSwapIdx(activeHalf);
        if (swapIdx === null) {
          if (curTok.playerName) {
            setSelectedGameSwap(activeHalf, idx);
            syncUnderlyingBoard();
            render();
            return;
          }
          ctx.openCustomPromptModal(
            'Assign Player to ' + curTok.pos,
            'Enter player name (leave blank to clear back to position placeholder):',
            curTok.playerName || '',
            newName => {
              curTok.playerName = (newName || '').trim();
              ctx.markGameDirty(true);
              syncUnderlyingBoard();
              render();
            }
          );
          return;
        }
        if (swapIdx === idx) {
          clearSelectedGameSwap();
          syncUnderlyingBoard();
          render();
          return;
        }
        const fromTok = tokens[swapIdx];
        clearSelectedGameSwap();
        if (fromTok) {
          const pA = (fromTok.playerName || '').trim();
          const pB = (curTok.playerName || '').trim();
          fromTok.playerName = pB;
          curTok.playerName = pA;
          if (fromTok.pos !== curTok.pos && typeof ctx.onLiveSubEvent === 'function') {
            if (pA) ctx.onLiveSubEvent({ kind: 'pos', off: pA, offPos: fromTok.pos, on: pA, onPos: curTok.pos });
            if (pB) ctx.onLiveSubEvent({ kind: 'pos', off: pB, offPos: curTok.pos, on: pB, onPos: fromTok.pos });
          }
          ctx.markGameDirty(true);
          syncUnderlyingBoard();
          render();
          if (pA && pB) ctx.showToast('Swapped ' + formatPlayerShortName(pA) + ' & ' + formatPlayerShortName(pB));
          else ctx.showToast('Moved ' + formatPlayerShortName(pA || pB) + ' to ' + getPositionFullLabel(curTok.pos) + ' (' + curTok.pos + ')');
        }
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseup', onMouseUp);
      finishDrag({ x: e.clientX, y: e.clientY });
    };
    const onTouchEnd = (e: TouchEvent) => {
      window.removeEventListener('touchmove', onPointerMove);
      window.removeEventListener('touchend', onTouchEnd);
      const pt = e.changedTouches?.[0];
      finishDrag(pt ? { x: pt.clientX, y: pt.clientY } : undefined);
    };

    el.addEventListener('mousedown', e => {
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      origX = Number(tokens[idx]?.x ?? 50);
      origY = Number(tokens[idx]?.y ?? 50);
      el.style.zIndex = '40';
      window.addEventListener('mousemove', onPointerMove);
      window.addEventListener('mouseup', onMouseUp);
    });
    el.addEventListener(
      'touchstart',
      e => {
        dragging = true;
        moved = false;
        const pt = e.touches[0];
        startX = pt.clientX;
        startY = pt.clientY;
        origX = Number(tokens[idx]?.x ?? 50);
        origY = Number(tokens[idx]?.y ?? 50);
        el.style.zIndex = '40';
        window.addEventListener('touchmove', onPointerMove, { passive: true });
        window.addEventListener('touchend', onTouchEnd);
      },
      { passive: true }
    );
  });
}
