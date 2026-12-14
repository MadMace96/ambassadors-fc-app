export interface MatchClockControlContext {
  getMatchClockSeconds: () => number;
  setMatchClockSeconds: (s: number) => void;
  getMatchClockInitialSeconds: () => number;
  setMatchClockInitialSeconds: (s: number) => void;
  getMatchClockInterval: () => ReturnType<typeof setInterval> | null;
  setMatchClockInterval: (iv: ReturnType<typeof setInterval> | null) => void;
  updateMatchClockDisplay: () => void;
  stopMatchClock: () => void;
  showToast: (msg: string) => void;
}

export function formatClockSeconds(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

export function parseClockInputToSeconds(rawVal: unknown, fallbackSeconds = 25 * 60): number {
  const clean = String(rawVal || '').trim();
  if (!clean) return fallbackSeconds;
  if (clean.includes(':')) {
    const parts = clean.split(':');
    const mins = parseInt(parts[0], 10) || 0;
    const secs = parseInt(parts[1], 10) || 0;
    return Math.max(0, mins * 60 + secs);
  }
  const minsOnly = parseInt(clean, 10);
  return Number.isNaN(minsOnly) ? fallbackSeconds : Math.max(0, minsOnly * 60);
}

export function bindMatchClockControls(ctx: MatchClockControlContext): void {
  const matchClockInput = document.getElementById('matchClockInput') as HTMLInputElement | null;
  const matchClockTargetInput = document.getElementById('matchClockTargetInput') as HTMLInputElement | null;
  const toggleMatchClockBtn = document.getElementById('toggleMatchClockBtn');
  const resetMatchClockBtn = document.getElementById('resetMatchClockBtn');

  if (matchClockInput) {
    matchClockInput.onkeydown = e => {
      if (e.key === 'Enter') matchClockInput.blur();
    };
    matchClockInput.onchange = () => {
      ctx.stopMatchClock();
      const targetSecs = Math.max(1, ctx.getMatchClockInitialSeconds() || 40 * 60);
      const parsed = parseClockInputToSeconds(matchClockInput.value, 0);
      const clamped = Math.min(parsed, targetSecs);
      ctx.setMatchClockSeconds(clamped);
      matchClockInput.value = formatClockSeconds(clamped);
      ctx.updateMatchClockDisplay();
    };
  }

  if (matchClockTargetInput) {
    matchClockTargetInput.onkeydown = e => {
      if (e.key === 'Enter') matchClockTargetInput.blur();
    };
    matchClockTargetInput.onchange = () => {
      const parsedTarget = Math.max(1, parseClockInputToSeconds(matchClockTargetInput.value, 40 * 60));
      ctx.setMatchClockInitialSeconds(parsedTarget);
      matchClockTargetInput.value = formatClockSeconds(parsedTarget);
      if (ctx.getMatchClockSeconds() >= parsedTarget) {
        ctx.stopMatchClock();
        ctx.setMatchClockSeconds(0);
      }
      ctx.updateMatchClockDisplay();
    };
  }

  if (toggleMatchClockBtn) {
    toggleMatchClockBtn.onclick = () => {
      if (ctx.getMatchClockInterval()) {
        ctx.stopMatchClock();
        return;
      }
      let targetSecs = Math.max(1, ctx.getMatchClockInitialSeconds() || 40 * 60);
      if (matchClockTargetInput) {
        const parsedTarget = Math.max(1, parseClockInputToSeconds(matchClockTargetInput.value, targetSecs));
        targetSecs = parsedTarget;
        ctx.setMatchClockInitialSeconds(targetSecs);
      }
      if (ctx.getMatchClockSeconds() >= targetSecs) {
        ctx.setMatchClockSeconds(0);
      }
      ctx.updateMatchClockDisplay();
      toggleMatchClockBtn.textContent = 'Pause';
      const iv = setInterval(() => {
        const curSecs = ctx.getMatchClockSeconds();
        const limitSecs = Math.max(1, ctx.getMatchClockInitialSeconds() || 40 * 60);
        if (curSecs < limitSecs) {
          const nextSecs = curSecs + 1;
          ctx.setMatchClockSeconds(nextSecs);
          ctx.updateMatchClockDisplay();
          if (nextSecs >= limitSecs) {
            ctx.stopMatchClock();
            ctx.showToast('Half / Match Timer reached ' + formatClockSeconds(limitSecs) + '!');
          }
        } else {
          ctx.stopMatchClock();
          ctx.showToast('Half / Match Timer reached ' + formatClockSeconds(limitSecs) + '!');
        }
      }, 1000);
      ctx.setMatchClockInterval(iv);
    };
  }

  if (resetMatchClockBtn) {
    resetMatchClockBtn.onclick = () => {
      ctx.stopMatchClock();
      ctx.setMatchClockSeconds(0);
      ctx.updateMatchClockDisplay();
    };
  }
}
