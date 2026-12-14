import { FORMATIONS } from '../../shared/constants.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import type { LargeFieldModalContext } from './largeFieldModal.ts';

export function renderAndBindLargeGamePitch(params: {
  ctx: LargeFieldModalContext;
  pitchStage: HTMLElement | null;
  tokens: Array<Record<string, any>>;
  formationName: string;
  oppFormation: string;
  showOverlay: boolean;
  playerMetaByName: Map<string, Record<string, any>>;
  syncUnderlyingBoard: () => void;
  render: () => void;
}): void {
  const { ctx, pitchStage, tokens, formationName, oppFormation, showOverlay, playerMetaByName, syncUnderlyingBoard, render } = params;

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
            return (
              '<div class="pitch-token ' + (hasPlayer ? 'team-navy' : 'team-white') + '" data-tok-idx="' + idx + '"' + (hasPlayer ? ' title="' + escapeHtml(tok.playerName || '') + '"' : '') + ' style="left:' + tok.x + '%;top:' + tok.y + '%;">' +
                '<span style="opacity:0.78;font-size:0.66rem;margin-right:4px;">' + escapeHtml(tok.pos) + '</span>' +
                (hasPlayer ? (jNum ? '#' + escapeHtml(jNum) + ' ' : '') + escapeHtml(formatPlayerShortName(tok.playerName)) : '<span style="font-style:italic;opacity:0.75;">Drop Player</span>') +
                (isCallUpTok ? ' <span class="callup-badge" style="margin-left:3px;">CALL-UP</span>' : '') +
                (isLimitedTok ? ' <span class="badge badge-amber" style="font-size:0.52rem;padding:0 4px;margin-left:3px;">LIM</span>' : '') +
              '</div>'
            );
          })
          .join('') +
      '</div>';
  }

  const pitch = document.getElementById('largeGamePitchCanvas');
  if (!pitch) return;

  pitch.querySelectorAll('.pitch-token').forEach(node => {
    const el = node as HTMLElement;
    const idx = parseInt(el.getAttribute('data-tok-idx') || '0', 10);
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;

    el.addEventListener('dragover', e => {
      e.preventDefault();
      el.style.transform = 'translate(-50%, -50%) scale(1.12)';
      el.style.boxShadow = '0 0 0 4px #38bdf8, 0 6px 14px rgba(0,0,0,0.4)';
    });
    el.addEventListener('dragleave', () => {
      el.style.transform = 'translate(-50%, -50%)';
      el.style.boxShadow = '';
    });
    el.addEventListener('drop', e => {
      e.preventDefault();
      el.style.transform = 'translate(-50%, -50%)';
      el.style.boxShadow = '';
      const droppedPlayer = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
      if (droppedPlayer) {
        tokens.forEach(t => {
          if (t.playerName === droppedPlayer) t.playerName = '';
        });
        tokens[idx].playerName = droppedPlayer;
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
        ctx.showToast('Assigned ' + formatPlayerShortName(droppedPlayer) + ' to ' + tokens[idx].pos);
      }
    });

    const onPointerMove = (e: MouseEvent | TouchEvent) => {
      if (!dragging) return;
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
      if (moved) {
        const elUnder = dropClient ? document.elementFromPoint(dropClient.x, dropClient.y) : null;
        if (elUnder && elUnder.closest('.scrimmage-large-sidebar') && tokens[idx]?.playerName) {
          const removed = tokens[idx].playerName;
          tokens[idx].playerName = '';
          ctx.markGameDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Moved ' + formatPlayerShortName(removed) + ' to Bench');
          return;
        }
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
      } else {
        ctx.openCustomPromptModal(
          'Assign Player to ' + tokens[idx].pos,
          'Enter player name (leave blank to clear back to position placeholder):',
          tokens[idx].playerName || '',
          newName => {
            tokens[idx].playerName = (newName || '').trim();
            ctx.markGameDirty(true);
            syncUnderlyingBoard();
            render();
          }
        );
      }
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseup', onMouseUp);
      finishDrag();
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
        el.style.zIndex = '40';
        window.addEventListener('touchmove', onPointerMove, { passive: true });
        window.addEventListener('touchend', onTouchEnd);
      },
      { passive: true }
    );
  });
}
