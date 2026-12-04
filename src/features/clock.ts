export function formatClockSeconds(totalSecs: number): string {
  const m = Math.floor(Math.max(0, totalSecs) / 60);
  const s = Math.max(0, totalSecs) % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

export function parseClockInputToSeconds(rawVal: unknown): number {
  const clean = String(rawVal || '').trim();
  if (!clean) return 25 * 60;
  if (clean.includes(':')) {
    const parts = clean.split(':');
    const mins = parseInt(parts[0], 10) || 0;
    const secs = parseInt(parts[1], 10) || 0;
    return Math.max(0, mins * 60 + secs);
  }
  const minsOnly = parseInt(clean, 10);
  return Number.isNaN(minsOnly) ? 25 * 60 : Math.max(0, minsOnly * 60);
}
