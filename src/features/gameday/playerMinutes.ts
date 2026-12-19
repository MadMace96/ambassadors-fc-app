import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { formatClockSeconds } from './clock.ts';

export interface SubLogEntry {
  minute: string;
  off: string;
  on: string;
  half?: number;
  timestampSeconds?: number;
  onTimestampSeconds?: number;
  kind?: 'sub' | 'pos';
  offPos?: string;
  onPos?: string;
}

export interface LiveSubEventInput {
  kind?: 'sub' | 'pos';
  off?: string;
  on?: string;
  offPos?: string;
  onPos?: string;
}

export interface PlayerPositionTime {
  pos: string;
  seconds: number;
}

export interface LivePlayerMinutesRow {
  key: string;
  name: string;
  seconds: number;
  pctPlayed: number;
  onField: boolean;
  positions: PlayerPositionTime[];
}

export interface LivePlayerMinutesSummary {
  totalMatchSeconds: number;
  secondsByKey: Map<string, number>;
  pctByKey: Map<string, number>;
  posSecondsByKey: Map<string, Map<string, number>>;
  onFieldKeys: Set<string>;
  rows: LivePlayerMinutesRow[];
  hasClockOrSubs: boolean;
}

const normPos = (raw?: string): string => String(raw || '').trim().toUpperCase() || 'FLEX';

export function formatPlayingTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return m + ':' + String(s).padStart(2, '0');
}

export function parseSubLogTimestampSeconds(
  entry: Partial<SubLogEntry>,
  field: 'off' | 'on' = 'off'
): number {
  if (field === 'on' && typeof entry.onTimestampSeconds === 'number' && Number.isFinite(entry.onTimestampSeconds)) {
    return Math.max(0, Math.floor(entry.onTimestampSeconds));
  }
  if (typeof entry.timestampSeconds === 'number' && Number.isFinite(entry.timestampSeconds)) {
    return Math.max(0, Math.floor(entry.timestampSeconds));
  }
  const raw = String(entry.minute || '').trim();
  const mmss = raw.match(/(\d+)\s*:\s*(\d{1,2})/);
  if (mmss) return Math.max(0, parseInt(mmss[1], 10) * 60 + parseInt(mmss[2], 10));
  const minsMatch = raw.match(/(\d+)/);
  if (minsMatch) return Math.max(0, parseInt(minsMatch[1], 10) * 60);
  return 0;
}

function getOrderedHalfSubs(subLogs: SubLogEntry[], half: number) {
  return (Array.isArray(subLogs) ? subLogs : [])
    .map((entry, origIdx) => ({
      entry,
      origIdx,
      halfNum: entry && entry.half != null ? Number(entry.half) : 1,
      offTs: entry ? parseSubLogTimestampSeconds(entry, 'off') : 0,
      onTs: entry ? parseSubLogTimestampSeconds(entry, 'on') : 0
    }))
    .filter(x => x.entry && x.halfNum === half);
}

function reconstructStartingPositionsForHalf(
  currentSlots: Array<{ playerName?: string; pos?: string }>,
  halfSubs: ReturnType<typeof getOrderedHalfSubs>
): Map<string, { name: string; pos: string }> {
  const starters = new Map<string, { name: string; pos: string }>();
  (Array.isArray(currentSlots) ? currentSlots : []).forEach(sl => {
    const clean = String(sl?.playerName || '').trim();
    if (clean) starters.set(clean.toLowerCase(), { name: clean, pos: normPos(sl?.pos) });
  });

  // Walk newest -> oldest (higher timestamp first; lower origIdx = newer since unshift is used)
  const desc = [...halfSubs].sort((a, b) => b.offTs - a.offTs || a.origIdx - b.origIdx);
  desc.forEach(({ entry }) => {
    const offName = String(entry.off || '').trim();
    const onName = String(entry.on || '').trim();
    if (entry.kind === 'pos') {
      const target = offName || onName;
      if (!target) return;
      const key = target.toLowerCase();
      const prev = starters.get(key);
      starters.set(key, { name: prev?.name || target, pos: normPos(entry.offPos || prev?.pos) });
      return;
    }
    const onKey = onName ? onName.toLowerCase() : '';
    const slotPos = normPos(entry.onPos || (onKey && starters.get(onKey)?.pos) || entry.offPos);
    if (onKey) starters.delete(onKey);
    if (offName) {
      starters.set(offName.toLowerCase(), { name: offName, pos: normPos(entry.offPos || slotPos) });
    }
  });
  return starters;
}

export function computeLiveMatchPlayerMinutes(params: {
  gameLineups: Record<number, Array<{ playerName?: string; pos?: string }>>;
  subLogs: SubLogEntry[];
  activeHalf: number;
  matchClockSeconds: number;
  matchClockInitialSeconds: number;
  halfDurationsSeconds?: Record<number, number>;
  rosterNames?: string[];
}): LivePlayerMinutesSummary {
  const { gameLineups, subLogs, activeHalf, matchClockSeconds, matchClockInitialSeconds, halfDurationsSeconds = {}, rosterNames = [] } = params;

  const secondsByKey = new Map<string, number>();
  const posSecondsByKey = new Map<string, Map<string, number>>();
  const displayNameByKey = new Map<string, string>();
  const activePosByKey = new Map<string, string>();
  const onFieldKeys = new Set<string>();

  const rememberName = (raw: string) => {
    const clean = String(raw || '').trim();
    if (!clean) return '';
    const key = clean.toLowerCase();
    if (!displayNameByKey.has(key)) displayNameByKey.set(key, clean);
    if (!secondsByKey.has(key)) secondsByKey.set(key, 0);
    if (!posSecondsByKey.has(key)) posSecondsByKey.set(key, new Map());
    return key;
  };

  const addTime = (key: string, pos: string, dur: number) => {
    if (dur <= 0) return;
    secondsByKey.set(key, (secondsByKey.get(key) || 0) + dur);
    const pMap = posSecondsByKey.get(key) || new Map<string, number>();
    const np = normPos(pos);
    pMap.set(np, (pMap.get(np) || 0) + dur);
    posSecondsByKey.set(key, pMap);
  };

  rosterNames.forEach(rememberName);
  const activeSlots = Array.isArray(gameLineups?.[activeHalf]) ? gameLineups[activeHalf] : [];
  activeSlots.forEach(sl => {
    const k = rememberName(sl?.playerName || '');
    if (k) {
      onFieldKeys.add(k);
      activePosByKey.set(k, normPos(sl?.pos));
    }
  });

  const safeClock = Math.max(0, Math.floor(matchClockSeconds || 0));
  const safeHalfTarget = Math.max(0, Math.floor(matchClockInitialSeconds || 0));
  const hasClockOrSubs = safeClock > 0 || (Array.isArray(subLogs) && subLogs.length > 0);
  let totalMatchSeconds = 0;

  [1, 2].forEach(half => {
    const slots = Array.isArray(gameLineups?.[half]) ? gameLineups[half] : [];
    const halfSubs = getOrderedHalfSubs(subLogs, half);
    const maxSubTs = halfSubs.reduce((mx, x) => Math.max(mx, x.offTs, x.onTs), 0);

    const savedHalfDur = Math.max(0, Math.floor(Number(halfDurationsSeconds?.[half] || 0)));
    let halfEndSecs = 0;
    if (half === activeHalf) {
      halfEndSecs = Math.max(safeClock, maxSubTs, savedHalfDur);
    } else if (half < activeHalf) {
      const hasStarters = slots.some(s => String(s?.playerName || '').trim());
      if (savedHalfDur > 0) {
        halfEndSecs = Math.max(savedHalfDur, maxSubTs);
      } else {
        halfEndSecs = hasStarters || halfSubs.length > 0 ? Math.max(safeHalfTarget, maxSubTs) : 0;
      }
    } else {
      halfEndSecs = Math.max(savedHalfDur, halfSubs.length > 0 ? maxSubTs : 0);
    }

    if (halfEndSecs <= 0) {
      slots.forEach(sl => rememberName(sl?.playerName || ''));
      return;
    }
    totalMatchSeconds += halfEndSecs;

    const starters = reconstructStartingPositionsForHalf(slots, halfSubs);
    const onFieldState = new Map<string, { pos: string; startT: number }>();
    starters.forEach(({ name, pos }, key) => {
      rememberName(name);
      onFieldState.set(key, { pos, startT: 0 });
    });

    const events: Array<{ ts: number; kind: 'off' | 'on' | 'pos'; name: string; pos: string; fromPos?: string; order: number }> = [];
    halfSubs.forEach(({ entry, origIdx, offTs, onTs }) => {
      const offName = String(entry.off || '').trim();
      const onName = String(entry.on || '').trim();
      const order = -origIdx;
      if (entry.kind === 'pos') {
        const pName = onName || offName;
        if (!pName) return;
        rememberName(pName);
        events.push({ ts: Math.min(halfEndSecs, offTs), kind: 'pos', name: pName, fromPos: normPos(entry.offPos), pos: normPos(entry.onPos), order });
        return;
      }
      if (offName) {
        rememberName(offName);
        events.push({ ts: Math.min(halfEndSecs, offTs), kind: 'off', name: offName, pos: normPos(entry.offPos || entry.onPos), order });
      }
      if (onName) {
        rememberName(onName);
        events.push({ ts: Math.min(halfEndSecs, onTs), kind: 'on', name: onName, pos: normPos(entry.onPos || entry.offPos), order: order + 0.1 });
      }
    });
    events.sort((a, b) => a.ts - b.ts || a.order - b.order);

    events.forEach(ev => {
      const key = ev.name.toLowerCase();
      if (ev.kind === 'pos') {
        const cur = onFieldState.get(key);
        if (cur) {
          addTime(key, cur.pos, Math.max(0, ev.ts - cur.startT));
          onFieldState.set(key, { pos: ev.pos, startT: ev.ts });
        }
      } else if (ev.kind === 'off') {
        const cur = onFieldState.get(key);
        if (cur) {
          addTime(key, cur.pos, Math.max(0, ev.ts - cur.startT));
          onFieldState.delete(key);
        }
      } else if (!onFieldState.has(key)) {
        onFieldState.set(key, { pos: ev.pos, startT: ev.ts });
      }
    });

    onFieldState.forEach((cur, key) => {
      addTime(key, cur.pos, Math.max(0, halfEndSecs - cur.startT));
    });
  });

  const pctByKey = new Map<string, number>();
  const rows: LivePlayerMinutesRow[] = Array.from(displayNameByKey.entries())
    .map(([key, name]) => {
      const secs = secondsByKey.get(key) || 0;
      const pctPlayed = totalMatchSeconds > 0 ? Math.min(100, Math.round((secs / totalMatchSeconds) * 100)) : 0;
      pctByKey.set(key, pctPlayed);
      const pMap = posSecondsByKey.get(key) || new Map<string, number>();
      const positions: PlayerPositionTime[] = Array.from(pMap.entries())
        .filter(([, s]) => s > 0)
        .map(([pos, seconds]) => ({ pos, seconds }))
        .sort((a, b) => b.seconds - a.seconds);
      if (positions.length === 0 && activePosByKey.has(key)) {
        positions.push({ pos: activePosByKey.get(key) || 'FLEX', seconds: 0 });
      }
      return { key, name, seconds: secs, pctPlayed, onField: onFieldKeys.has(key), positions };
    })
    .sort((a, b) => Number(b.onField) - Number(a.onField) || b.seconds - a.seconds || a.name.localeCompare(b.name));

  return { totalMatchSeconds, secondsByKey, pctByKey, posSecondsByKey, onFieldKeys, rows, hasClockOrSubs };
}

export function recordLiveSubEvent(params: {
  subLogs: SubLogEntry[];
  activeHalf: number;
  matchClockSeconds: number;
  isClockRunning: boolean;
} & LiveSubEventInput): { logged: boolean; message?: string; entry?: SubLogEntry } {
  const { subLogs, activeHalf, matchClockSeconds, isClockRunning, kind = 'sub' } = params;
  const off = String(params.off || '').trim();
  const on = String(params.on || '').trim();
  const offPos = params.offPos ? normPos(params.offPos) : undefined;
  const onPos = params.onPos ? normPos(params.onPos) : undefined;
  if (!off && !on) return { logged: false };
  const safeSecs = Math.max(0, Math.floor(matchClockSeconds || 0));
  if (!isClockRunning && safeSecs <= 0) return { logged: false };

  const stamp = formatClockSeconds(safeSecs);

  if (kind === 'pos') {
    const pName = on || off;
    if (!pName || !offPos || !onPos || offPos === onPos) return { logged: false };
    const entry: SubLogEntry = { kind: 'pos', minute: stamp, timestampSeconds: safeSecs, off: pName, on: pName, offPos, onPos, half: activeHalf };
    subLogs.unshift(entry);
    return { logged: true, entry, message: formatPlayerShortName(pName) + ' moved ' + offPos + ' → ' + onPos + ' at ' + stamp };
  }

  if (off && on && off.toLowerCase() !== on.toLowerCase()) {
    const entry: SubLogEntry = { kind: 'sub', minute: stamp, timestampSeconds: safeSecs, off, on, offPos, onPos: onPos || offPos, half: activeHalf };
    subLogs.unshift(entry);
    return { logged: true, entry, message: 'Sub ' + formatPlayerShortName(off) + ' → ' + formatPlayerShortName(on) + ' logged at ' + stamp };
  }

  if (off && !on) {
    const entry: SubLogEntry = { kind: 'sub', minute: stamp, timestampSeconds: safeSecs, off, on: '', offPos, half: activeHalf };
    subLogs.unshift(entry);
    return { logged: true, entry, message: formatPlayerShortName(off) + ' subbed OFF at ' + stamp };
  }

  if (!off && on) {
    const unpaired = subLogs.find(
      s => s && s.kind !== 'pos' && (s.half == null || Number(s.half) === activeHalf) && s.off && !s.on && s.off.toLowerCase() !== on.toLowerCase()
    );
    if (unpaired) {
      unpaired.on = on;
      unpaired.onTimestampSeconds = safeSecs;
      if (onPos) unpaired.onPos = onPos;
      return { logged: true, entry: unpaired, message: 'Sub ' + formatPlayerShortName(unpaired.off) + ' → ' + formatPlayerShortName(on) + ' logged at ' + stamp };
    }
    const entry: SubLogEntry = { kind: 'sub', minute: stamp, timestampSeconds: safeSecs, off: '', on, onPos, half: activeHalf };
    subLogs.unshift(entry);
    return { logged: true, entry, message: formatPlayerShortName(on) + ' subbed ON at ' + stamp };
  }

  return { logged: false };
}

export function renderLivePlayerMinutesView(summary: LivePlayerMinutesSummary): void {
  const box = document.getElementById('livePlayerMinutesBox');
  if (!box) return;
  if (summary.rows.length === 0) {
    box.innerHTML = '<div class="gd-player-mins-empty">Assign players to the lineup to track live playing time.</div>';
    return;
  }
  box.innerHTML =
    '<div class="gd-player-mins-head">' +
      '<span>Playing Time &amp; Positions</span>' +
      '<span class="gd-player-mins-sub">' +
        (summary.hasClockOrSubs
          ? 'Match clock: ' + formatPlayingTime(summary.totalMatchSeconds) + ' • % played &amp; time by position'
          : 'Start timer to track minutes, % played &amp; positions') +
      '</span>' +
    '</div>' +
    '<div class="gd-player-mins-grid">' +
      summary.rows
        .map(r => {
          const posHtml = r.positions.length
            ? '<div class="gd-player-pos-list">' +
              r.positions
                .map(
                  p =>
                    '<span class="gd-player-pos-pill">' +
                      '<span class="gd-player-pos-code">' + escapeHtml(p.pos) + '</span> ' +
                      '<span data-player-pos-time="' + escapeHtml(r.key + '|' + p.pos) + '">' + formatPlayingTime(p.seconds) + '</span>' +
                    '</span>'
                )
                .join('') +
              '</div>'
            : '';
          return (
            '<div class="gd-player-mins-chip' + (r.onField ? ' is-on-field' : '') + '" data-player-mins-row="' + escapeHtml(r.key) + '">' +
              '<div class="gd-player-mins-top">' +
                '<span class="gd-player-mins-dot" aria-hidden="true"></span>' +
                '<span class="gd-player-mins-name" title="' + escapeHtml(r.name) + '">' + escapeHtml(formatPlayerShortName(r.name)) + '</span>' +
                '<span class="gd-player-mins-pct" data-player-mins-row-pct="' + escapeHtml(r.key) + '">' + r.pctPlayed + '%</span>' +
                '<span class="gd-player-mins-time" data-player-mins-row-time="' + escapeHtml(r.key) + '">' + formatPlayingTime(r.seconds) + '</span>' +
              '</div>' +
              posHtml +
            '</div>'
          );
        })
        .join('') +
    '</div>';
}

export function renderPlayerMinutesPctBadge(
  rawName: string,
  summary: LivePlayerMinutesSummary | null
): string {
  const key = String(rawName || '').trim().toLowerCase();
  if (!key || !summary) return '';
  const pct = summary.pctByKey.get(key) || 0;
  const visStyle = summary.hasClockOrSubs ? '' : ' style="display:none;"';
  return (
    '<span class="gd-player-mins-pct gd-inline-pct" data-player-mins-inline-pct="' +
    escapeHtml(key) +
    '" data-player-mins-row-pct="' +
    escapeHtml(key) +
    '"' +
    visStyle +
    '>' +
    pct +
    '%</span>'
  );
}

export function renderPlayerMinutesInlineMeta(
  rawName: string,
  summary: LivePlayerMinutesSummary | null,
  opts?: { omitPct?: boolean }
): string {
  const key = String(rawName || '').trim().toLowerCase();
  if (!key || !summary) return '';
  const pct = summary.pctByKey.get(key) || 0;
  const posMap = summary.posSecondsByKey.get(key);
  const posEntries = posMap
    ? Array.from(posMap.entries())
        .filter(([, s]) => s > 0)
        .sort((a, b) => b[1] - a[1])
    : [];
  const omitPct = Boolean(opts?.omitPct);
  if (omitPct && posEntries.length === 0) return '';
  const visStyle = summary.hasClockOrSubs ? '' : ' style="display:none;"';
  const posHtml = posEntries
    .map(
      ([pos, secs]) =>
        '<span class="gd-player-pos-pill">' +
        '<span class="gd-player-pos-code">' + escapeHtml(pos) + '</span> ' +
        '<span data-player-pos-time="' + escapeHtml(key + '|' + pos) + '">' + formatPlayingTime(secs) + '</span>' +
        '</span>'
    )
    .join('');
  return (
    '<div class="gd-card-mins-meta" data-player-mins-meta="' + escapeHtml(key) + '"' + visStyle + '>' +
    (omitPct ? '' : '<span class="gd-player-mins-pct" data-player-mins-row-pct="' + escapeHtml(key) + '">' + pct + '%</span>') +
    posHtml +
    '</div>'
  );
}

export function updateLivePlayerMinutesDom(summary: LivePlayerMinutesSummary): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLElement>('[data-player-mins-badge]').forEach(el => {
    const key = (el.getAttribute('data-player-mins-badge') || '').toLowerCase();
    if (!key) return;
    el.textContent = formatPlayingTime(summary.secondsByKey.get(key) || 0);
    el.style.display = summary.hasClockOrSubs ? 'inline-flex' : 'none';
  });
  document.querySelectorAll<HTMLElement>('[data-player-mins-inline-pct]').forEach(el => {
    const key = (el.getAttribute('data-player-mins-inline-pct') || '').toLowerCase();
    if (!key) return;
    el.textContent = (summary.pctByKey.get(key) || 0) + '%';
    el.style.display = summary.hasClockOrSubs ? 'inline-flex' : 'none';
  });
  document.querySelectorAll<HTMLElement>('[data-player-mins-meta]').forEach(el => {
    el.style.display = summary.hasClockOrSubs && el.children.length > 0 ? 'flex' : 'none';
  });
  document.querySelectorAll<HTMLElement>('[data-player-mins-row-time]').forEach(el => {
    const key = (el.getAttribute('data-player-mins-row-time') || '').toLowerCase();
    if (key) el.textContent = formatPlayingTime(summary.secondsByKey.get(key) || 0);
  });
  document.querySelectorAll<HTMLElement>('[data-player-mins-row-pct]').forEach(el => {
    const key = (el.getAttribute('data-player-mins-row-pct') || '').toLowerCase();
    if (key) el.textContent = (summary.pctByKey.get(key) || 0) + '%';
  });
  document.querySelectorAll<HTMLElement>('[data-player-pos-time]').forEach(el => {
    const raw = el.getAttribute('data-player-pos-time') || '';
    const sep = raw.lastIndexOf('|');
    if (sep <= 0) return;
    const key = raw.slice(0, sep).toLowerCase();
    const pos = raw.slice(sep + 1).toUpperCase();
    const secs = summary.posSecondsByKey.get(key)?.get(pos) || 0;
    el.textContent = formatPlayingTime(secs);
  });
}
