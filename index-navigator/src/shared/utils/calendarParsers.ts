import { addDaysIso, getLocalTodayIso, parseEventTimeMinutes, toIsoDate } from './text.ts';

export interface ParsedScheduleEvent {
  externalUid: string;
  kind: 'game' | 'session';
  date: string;
  time: string;
  title: string;
  location: string;
}

export function sortCalendarEventsChronologically<T extends { date?: string; time?: string; title?: string; id?: string }>(events: T[]): T[] {
  return [...(Array.isArray(events) ? events : [])].sort((a, b) => {
    const dateCmp = String((a && a.date) || '').localeCompare(String((b && b.date) || ''));
    if (dateCmp !== 0) return dateCmp;
    const minA = parseEventTimeMinutes(a && a.time);
    const minB = parseEventTimeMinutes(b && b.time);
    if (minA !== minB) return minA - minB;
    const titleCmp = String((a && a.title) || '').localeCompare(String((b && b.title) || ''));
    if (titleCmp !== 0) return titleCmp;
    return String((a && a.id) || '').localeCompare(String((b && b.id) || ''));
  });
}

export function expandSkipDatesSet(rawSkipText: unknown): Set<string> {
  const skipSet = new Set<string>();
  const tokens = String(rawSkipText || '').split(/[\r\n,;]+/).map(s => s.trim()).filter(Boolean);
  tokens.forEach(tok => {
    const rangeMatch = tok.match(/^(\d{4}-\d{2}-\d{2})\s*(?:to|thru|through|-)\s*(\d{4}-\d{2}-\d{2})$/i);
    if (rangeMatch) {
      let cur = rangeMatch[1];
      const end = rangeMatch[2];
      let guard = 0;
      while (cur <= end && guard < 120) {
        skipSet.add(cur);
        cur = addDaysIso(cur, 1);
        guard++;
      }
      return;
    }
    const isoMatch = tok.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoMatch) {
      skipSet.add(isoMatch[1]);
      return;
    }
    const parsed = new Date(tok);
    if (!isNaN(parsed.getTime())) {
      skipSet.add(toIsoDate(parsed));
    }
  });
  return skipSet;
}

export function computeCommonHolidaysInRange(startIso: string, endIso: string): string[] {
  const startYear = parseInt(String(startIso).slice(0, 4), 10) || new Date().getFullYear();
  const endYear = parseInt(String(endIso).slice(0, 4), 10) || startYear;
  const results: string[] = [];
  const nthWeekday = (year: number, monthIdx: number, weekday: number, nth: number): string => {
    const first = new Date(year, monthIdx, 1, 12);
    const offset = (weekday - first.getDay() + 7) % 7;
    return toIsoDate(new Date(year, monthIdx, 1 + offset + (nth - 1) * 7, 12));
  };
  const lastWeekday = (year: number, monthIdx: number, weekday: number): string => {
    const last = new Date(year, monthIdx + 1, 0, 12);
    const offset = (last.getDay() - weekday + 7) % 7;
    return toIsoDate(new Date(year, monthIdx + 1, 0 - offset, 12));
  };

  for (let yr = startYear; yr <= endYear; yr++) {
    const tgiving = nthWeekday(yr, 10, 4, 4);
    results.push(tgiving);
    results.push(addDaysIso(tgiving, 1));
    results.push(yr + '-12-24 to ' + (yr + 1) + '-01-02');
    results.push(nthWeekday(yr, 0, 1, 3)); // MLK Day
    results.push(nthWeekday(yr, 1, 1, 3)); // Presidents Day
    results.push(lastWeekday(yr, 4, 1)); // Memorial Day
    results.push(yr + '-07-04');
    results.push(nthWeekday(yr, 8, 1, 1)); // Labor Day
  }
  return Array.from(new Set(results));
}

export function tryParseFlexibleDateString(rawText: unknown, refDate?: Date): string {
  const s = String(rawText || '').trim();
  if (!s) return '';
  const isoM = s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoM) return isoM[1];
  const baseNow = refDate instanceof Date ? refDate : new Date();
  const baseYear = baseNow.getFullYear();

  const mdyRegex = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
  let mdyM: RegExpExecArray | null;
  while ((mdyM = mdyRegex.exec(s)) !== null) {
    const mm = parseInt(mdyM[1], 10);
    const dd = parseInt(mdyM[2], 10);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) continue;
    if (!mdyM[3]) {
      const afterToken = s.slice(mdyM.index + mdyM[0].length);
      const beforeToken = s.slice(0, mdyM.index);
      const looksLikeAgeGroupContext = /^\s*(?:boys?|girls?|afc|fc|sc|united|academy|premier|elite|ecnl|npl|ga|b\b|g\b)/i.test(afterToken) ||
        /\b(?:vs\.?|versus|@|ambassadors|afc|fc|sc|boys?|girls?)\b/i.test(beforeToken);
      const isLeadingDateCol = /^\s*(?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*,?\s+)?$/.test(beforeToken) &&
        (/^\s*$/.test(afterToken) || /^\s*(?:,|\t|\||•|-|\d{1,2}:\d{2}\b)/.test(afterToken));
      if (looksLikeAgeGroupContext || !isLeadingDateCol) {
        if (!isLeadingDateCol && /\b(?:vs\.?|versus|@|afc|boys?|girls?|fc|sc|united|academy|ambassadors)\b/i.test(s)) {
          continue;
        }
        if (looksLikeAgeGroupContext) continue;
      }
    }
    let yyyy = mdyM[3] ? parseInt(mdyM[3], 10) : baseYear;
    if (yyyy < 100) yyyy += 2000;
    if (!mdyM[3]) {
      const candidate = new Date(yyyy, mm - 1, dd, 12);
      if ((baseNow.getTime() - candidate.getTime()) > 150 * 86400000) yyyy += 1;
    }
    return yyyy + '-' + String(mm).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
  }

  const monthNamesMap: Record<string, number> = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
    may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
    sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
  };
  const wordMonthM = s.match(/\b(?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*,?\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i);
  if (wordMonthM) {
    const mo = monthNamesMap[wordMonthM[1].toLowerCase()];
    const dd = parseInt(wordMonthM[2], 10);
    let yyyy = wordMonthM[3] ? parseInt(wordMonthM[3], 10) : baseYear;
    if (mo !== undefined && dd >= 1 && dd <= 31) {
      if (!wordMonthM[3]) {
        const candidate = new Date(yyyy, mo, dd, 12);
        if ((baseNow.getTime() - candidate.getTime()) > 150 * 86400000) yyyy += 1;
      }
      return yyyy + '-' + String(mo + 1).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
    }
  }
  return '';
}

export function stripLeadingDateAndTimeTokens(rawStr: unknown): string {
  return String(rawStr || '')
    .replace(/\b(?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*,?\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/gi, '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, '')
    .replace(/\b\d{1,2}:\d{2}\s*(?:AM|PM)?\b/gi, '')
    .replace(/^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\b/gi, '')
    .replace(/^[•|,\-\s]+|[•|,\-\s]+$/g, '')
    .trim();
}

export function normalizeFlexibleDateAndTime(rawLine: unknown) {
  const text = String(rawLine || '').trim();
  if (!text) return null;
  const hasPipeOrTab = /[|\t]/.test(text);
  const rawCols = hasPipeOrTab
    ? text.split(/[|\t]+/).map(s => s.trim()).filter(Boolean)
    : text.split(',').map(s => s.trim()).filter(Boolean);
  const dateVal = tryParseFlexibleDateString(rawCols[0]) || tryParseFlexibleDateString(text);
  if (!dateVal) return null;
  const timeMatch = text.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM)?)\b/i);
  const timeVal = timeMatch ? timeMatch[1].replace(/\s*(AM|PM)/i, (_, ap) => ' ' + ap.toUpperCase()).trim() : '';

  let remaining: string[] = [];
  if (hasPipeOrTab) {
    remaining = rawCols
      .map(col => (tryParseFlexibleDateString(col) === dateVal || /^\d{1,2}:\d{2}\s*(?:AM|PM)?$/i.test(col))
        ? stripLeadingDateAndTimeTokens(col)
        : col.trim())
      .filter(Boolean);
  } else {
    const cleaned = stripLeadingDateAndTimeTokens(text);
    remaining = cleaned
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  }
  if (remaining.length === 0) return null;
  return {
    date: dateVal,
    time: timeVal,
    title: remaining[0] || '',
    location: remaining[1] || ''
  };
}

export function extractCleanOpponentFromMatchup(rawMatchup: unknown, myTeamName?: string): string {
  let clean = String(rawMatchup || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const vsSplit = clean.split(/\s+(?:vs\.?|versus|@|at)\s+/i);
  if (vsSplit.length >= 2) {
    const left = vsSplit[0].trim();
    const right = vsSplit.slice(1).join(' vs ').trim();
    const myAgeTags = String(myTeamName || '').match(/\d{2}\/\d{2}|\bu\d{1,2}\b/gi) || [];
    const myTokens = String(myTeamName || '').toLowerCase().split(/[\s/]+/).filter(tok => tok.length >= 3 && tok !== 'afc' && tok !== 'boys' && tok !== 'girls');
    const matchesMyTeam = (side: string) => {
      const low = side.toLowerCase();
      if (low.includes('ambassador') || /\bafc\b/i.test(side)) return true;
      if (myAgeTags.some(tag => low.includes(tag.toLowerCase()))) return true;
      return myTokens.some(tok => low.includes(tok));
    };
    if (matchesMyTeam(left) && !matchesMyTeam(right)) clean = right;
    else if (matchesMyTeam(right) && !matchesMyTeam(left)) clean = left;
    else clean = right || left;
  }
  return clean.replace(/^(?:vs\.?|versus|@)\s+/i, '').trim();
}

export function parseWebScheduleText(rawText: unknown, kindMode?: string, myTeamName?: string): ParsedScheduleEvent[] {
  const lines = String(rawText || '').split(/\r?\n/).map(l => l.replace(/[ \f\v]+/g, ' ').trim()).filter(Boolean);
  const boilerplateRe = /^(home|away|schedule|standings|roster|overview|scores|details|watch|watch live|livestream|box score|final|upcoming|tbd|all games|filter|login|sign in|national 1|calendar|menu|back)$/i;

  const singleLineEvents: ParsedScheduleEvent[] = [];
  lines.forEach((line, idx) => {
    if (/^date[,|\t]/i.test(line) || boilerplateRe.test(line)) return;
    const hasPipeOrTab = /[|\t]/.test(line);
    if (!hasPipeOrTab && (line.match(/,/g) || []).length < 2) return;
    const info = normalizeFlexibleDateAndTime(line);
    if (!info || !info.date || !info.title) return;
    const rawTitle = info.title || 'Scheduled Event';
    const isGameDetected = /(?:\s@\s|\b(?:vs\.?|versus|game|match|scrimmage|cup|league|tournament|fixture)\b)/i.test(line);
    const resolvedKind: 'game' | 'session' = kindMode === 'game' ? 'game' : (kindMode === 'session' ? 'session' : (isGameDetected ? 'game' : 'session'));
    const cleanTitle = resolvedKind === 'game' ? (extractCleanOpponentFromMatchup(rawTitle, myTeamName) || rawTitle) : rawTitle;
    singleLineEvents.push({
      externalUid: 'csv_' + info.date + '_' + idx + '_' + cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, ''),
      kind: resolvedKind,
      date: info.date,
      time: info.time,
      title: cleanTitle,
      location: info.location || 'Field 1'
    });
  });
  if (singleLineEvents.length > 0) return singleLineEvents;

  const blocks: Array<{ date: string; rawLines: string[] }> = [];
  let currentBlock: { date: string; rawLines: string[] } | null = null;
  lines.forEach(line => {
    if (boilerplateRe.test(line) || /^\d+\s*-\s*\d+$/.test(line)) return;
    const detectedDate = tryParseFlexibleDateString(line);
    if (detectedDate) {
      if (currentBlock) blocks.push(currentBlock);
      currentBlock = { date: detectedDate, rawLines: [line] };
    } else if (currentBlock) {
      currentBlock.rawLines.push(line);
    }
  });
  if (currentBlock) blocks.push(currentBlock);

  const multiEvents: ParsedScheduleEvent[] = [];
  blocks.forEach((blk, idx) => {
    const joined = blk.rawLines.join(' \n ');
    const timeMatch = joined.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM)?)\b/i);
    const timeVal = timeMatch ? timeMatch[1].replace(/\s*(AM|PM)/i, (_, ap) => ' ' + ap.toUpperCase()).trim() : '';

    let locationVal = '';
    let matchupCandidate = '';
    const textLines: string[] = [];

    blk.rawLines.forEach(l => {
      if (tryParseFlexibleDateString(l) === blk.date) {
        const remainder = l.replace(/\b(?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*,?\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/i, '')
          .replace(/\b\d{4}-\d{2}-\d{2}\b/, '')
          .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/, '')
          .replace(/\b\d{1,2}:\d{2}\s*(?:AM|PM)?\b/gi, '')
          .replace(/^[•|,\-\s]+|[•|,\-\s]+$/g, '')
          .trim();
        if (remainder && !boilerplateRe.test(remainder)) textLines.push(remainder);
        return;
      }
      if (/^\d{1,2}:\d{2}\s*(?:AM|PM)?$/i.test(l)) return;
      if (/^(?:field|pitch|turf|complex|park|stadium|venue|location|high school|arena)\b|\b(?:field|pitch|turf)\s*#?\d+/i.test(l) && !/(?:\s@\s|\b(?:vs\.?|versus)\b)/i.test(l)) {
        if (!locationVal) locationVal = l.replace(/^(?:location|venue)\s*:\s*/i, '').trim();
        return;
      }
      textLines.push(l);
    });

    for (let i = 0; i < textLines.length; i++) {
      if (/^(?:vs\.?|versus|@)$/i.test(textLines[i]) && textLines[i - 1] && textLines[i + 1]) {
        matchupCandidate = textLines[i - 1] + ' vs ' + textLines[i + 1];
        break;
      }
      if (/(?:\s@\s|\b(?:vs\.?|versus)\b)/i.test(textLines[i])) {
        matchupCandidate = textLines[i];
        break;
      }
    }
    if (!matchupCandidate) {
      const vsTeamLines = textLines.filter(tl => tl.length >= 2 && !/^\d{1,2}:\d{2}/.test(tl) && tl !== locationVal);
      if (vsTeamLines.length >= 2) {
        const cleanedFirst = extractCleanOpponentFromMatchup(vsTeamLines[0] + ' vs ' + vsTeamLines[1], myTeamName);
        matchupCandidate = cleanedFirst || vsTeamLines[0];
      } else {
        matchupCandidate = vsTeamLines[0] || 'Scheduled Event';
      }
    }

    const isGameDetected = /(?:\s@\s|\b(?:vs\.?|versus|game|match|scrimmage|cup|league|tournament|fixture)\b)/i.test(joined) || (textLines.length >= 2 && kindMode !== 'session');
    const resolvedKind: 'game' | 'session' = kindMode === 'game' ? 'game' : (kindMode === 'session' ? 'session' : (isGameDetected ? 'game' : 'session'));
    const finalTitle = resolvedKind === 'game'
      ? (extractCleanOpponentFromMatchup(matchupCandidate, myTeamName) || matchupCandidate)
      : matchupCandidate;

    multiEvents.push({
      externalUid: 'web_' + blk.date + '_' + idx + '_' + finalTitle.toLowerCase().replace(/[^a-z0-9]/g, ''),
      kind: resolvedKind,
      date: blk.date,
      time: timeVal,
      title: finalTitle || 'Scheduled Event',
      location: locationVal || 'Field 1'
    });
  });

  return multiEvents;
}

export function extractScheduleEventsFromHtml(htmlText: unknown, kindMode?: string, myTeamName?: string): ParsedScheduleEvent[] {
  const results: ParsedScheduleEvent[] = [];
  try {
    if (typeof DOMParser === 'undefined') {
      return parseWebScheduleText(String(htmlText || '').replace(/<[^>]+>/g, '\n'), kindMode, myTeamName);
    }
    const doc = new DOMParser().parseFromString(String(htmlText || ''), 'text/html');
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(scr => {
      try {
        const parsed = JSON.parse(scr.textContent || 'null');
        const items = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed]);
        items.forEach((ev: any, idx: number) => {
          if (!ev || !/Event/i.test(String(ev['@type'] || '')) || !ev.startDate) return;
          const d = new Date(ev.startDate);
          if (isNaN(d.getTime())) return;
          const hr24 = d.getHours();
          const ap = hr24 >= 12 ? 'PM' : 'AM';
          const hr12 = (hr24 % 12) || 12;
          const rawName = String(ev.name || ev.description || 'Match');
          const isGame = kindMode === 'game' || (kindMode !== 'session' && /(?:SportsEvent|\s@\s|\b(?:vs\.?|versus|game|match)\b)/i.test(String(ev['@type'] || '') + ' ' + rawName));
          results.push({
            externalUid: 'jsonld_' + toIsoDate(d) + '_' + idx,
            kind: isGame ? 'game' : 'session',
            date: toIsoDate(d),
            time: hr12 + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + ap,
            title: isGame ? (extractCleanOpponentFromMatchup(rawName, myTeamName) || rawName) : rawName,
            location: (ev.location && (ev.location.name || ev.location.address)) || 'Field 1'
          });
        });
      } catch {
        // skip invalid json-ld block
      }
    });
    if (results.length > 0) return results;

    const lines: string[] = [];
    doc.querySelectorAll('tr').forEach(tr => {
      const cells = Array.from(tr.querySelectorAll('th,td')).map(td => (td.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (cells.length >= 2) lines.push(cells.join(' | '));
    });
    if (lines.length > 0) {
      const fromTable = parseWebScheduleText(lines.join('\n'), kindMode, myTeamName);
      if (fromTable.length > 0) return fromTable;
    }
    const bodyText = (doc.body && doc.body.innerText) ? doc.body.innerText : String(htmlText || '').replace(/<[^>]+>/g, '\n');
    return parseWebScheduleText(bodyText, kindMode, myTeamName);
  } catch {
    return [];
  }
}

export function parseIcsCalendarText(icsRawText: unknown, kindMode?: string, myTeamName?: string): ParsedScheduleEvent[] {
  const raw = String(icsRawText || '');
  if (!/BEGIN:VCALENDAR/i.test(raw) && !/BEGIN:VEVENT/i.test(raw)) {
    if (/<!doctype html|<html|<table|<script/i.test(raw)) {
      return extractScheduleEventsFromHtml(raw, kindMode, myTeamName);
    }
    return parseWebScheduleText(raw, kindMode, myTeamName);
  }

  const unfolded = raw.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  interface RawIcsEvent {
    uid: string;
    summary: string;
    location: string;
    dtstart: string;
    rrule: string;
    exdates: string[];
  }
  const events: RawIcsEvent[] = [];
  let cur: RawIcsEvent | null = null;

  const decodeIcsValue = (val: string) => String(val || '')
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();

  const parseIcsDateToken = (token: string) => {
    const clean = String(token || '').trim();
    const mDateOnly = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (mDateOnly) {
      return { date: mDateOnly[1] + '-' + mDateOnly[2] + '-' + mDateOnly[3], time: '' };
    }
    const mDateTime = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i);
    if (mDateTime) {
      const y = parseInt(mDateTime[1], 10);
      const mo = parseInt(mDateTime[2], 10) - 1;
      const da = parseInt(mDateTime[3], 10);
      const hh = parseInt(mDateTime[4], 10);
      const mi = parseInt(mDateTime[5], 10);
      const ss = parseInt(mDateTime[6], 10);
      const dObj = mDateTime[7]
        ? new Date(Date.UTC(y, mo, da, hh, mi, ss))
        : new Date(y, mo, da, hh, mi, ss);
      const hr24 = dObj.getHours();
      const ap = hr24 >= 12 ? 'PM' : 'AM';
      const hr12 = (hr24 % 12) || 12;
      return {
        date: toIsoDate(dObj),
        time: hr12 + ':' + String(dObj.getMinutes()).padStart(2, '0') + ' ' + ap
      };
    }
    return null;
  };

  unfolded.forEach(line => {
    if (/^BEGIN:VEVENT/i.test(line)) {
      cur = { uid: '', summary: '', location: '', dtstart: '', rrule: '', exdates: [] };
      return;
    }
    if (/^END:VEVENT/i.test(line) && cur) {
      events.push(cur);
      cur = null;
      return;
    }
    if (!cur) return;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) return;
    const propKey = line.slice(0, colonIdx).split(';')[0].toUpperCase();
    const propVal = line.slice(colonIdx + 1).trim();
    if (propKey === 'UID') cur.uid = propVal;
    else if (propKey === 'SUMMARY') cur.summary = decodeIcsValue(propVal);
    else if (propKey === 'LOCATION') cur.location = decodeIcsValue(propVal);
    else if (propKey === 'DTSTART') cur.dtstart = propVal;
    else if (propKey === 'RRULE') cur.rrule = propVal;
    else if (propKey === 'EXDATE') {
      propVal.split(',').forEach(tok => {
        const parsedEx = parseIcsDateToken(tok);
        if (parsedEx && parsedEx.date) cur!.exdates.push(parsedEx.date);
      });
    }
  });

  const expanded: ParsedScheduleEvent[] = [];
  const dayCodeToIdx: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  const maxHorizonIso = addDaysIso(getLocalTodayIso(), 270);

  events.forEach((ev, evIdx) => {
    const startInfo = parseIcsDateToken(ev.dtstart);
    if (!startInfo || !startInfo.date) return;
    const title = ev.summary || 'Calendar Event';
    const isGameDetected = /\b(vs\.?|versus|game|match|scrimmage|cup|league|tournament|fixture)\b/i.test(title);
    const resolvedKind: 'game' | 'session' = kindMode === 'game' ? 'game' : (kindMode === 'session' ? 'session' : (isGameDetected ? 'game' : 'session'));
    const exSet = new Set(ev.exdates || []);
    const baseUid = ev.uid || ('ics_' + evIdx + '_' + startInfo.date);

    if (!ev.rrule) {
      if (!exSet.has(startInfo.date)) {
        expanded.push({
          externalUid: baseUid + '_' + startInfo.date,
          kind: resolvedKind,
          date: startInfo.date,
          time: startInfo.time,
          title,
          location: ev.location || 'Field 1'
        });
      }
      return;
    }

    const ruleMap: Record<string, string> = {};
    ev.rrule.split(';').forEach(seg => {
      const [rk, rv] = seg.split('=');
      if (rk && rv) ruleMap[rk.toUpperCase()] = rv.toUpperCase();
    });
    const freq = ruleMap.FREQ || 'WEEKLY';
    const interval = Math.max(1, parseInt(ruleMap.INTERVAL || '1', 10) || 1);
    const maxCount = ruleMap.COUNT ? Math.min(80, parseInt(ruleMap.COUNT, 10) || 40) : 60;
    const untilInfo = ruleMap.UNTIL ? parseIcsDateToken(ruleMap.UNTIL) : null;
    const untilIso = (untilInfo && untilInfo.date) ? untilInfo.date : maxHorizonIso;
    const byDays = ruleMap.BYDAY
      ? ruleMap.BYDAY.split(',').map(d => dayCodeToIdx[d.slice(-2)]).filter(v => v !== undefined)
      : [];

    if (freq === 'WEEKLY') {
      const startDateObj = new Date(startInfo.date + 'T12:00:00');
      const allowedDays = byDays.length ? new Set(byDays) : new Set([startDateObj.getDay()]);
      let cursorIso = startInfo.date;
      let added = 0;
      let safety = 0;
      while (cursorIso <= untilIso && added < maxCount && safety < 365) {
        const curD = new Date(cursorIso + 'T12:00:00');
        const daysDiff = Math.round((curD.getTime() - startDateObj.getTime()) / 86400000);
        const weekNum = Math.floor(daysDiff / 7);
        if (weekNum % interval === 0 && allowedDays.has(curD.getDay()) && !exSet.has(cursorIso)) {
          expanded.push({
            externalUid: baseUid + '_' + cursorIso,
            kind: resolvedKind,
            date: cursorIso,
            time: startInfo.time,
            title,
            location: ev.location || 'Field 1'
          });
          added += 1;
        }
        cursorIso = addDaysIso(cursorIso, 1);
        safety += 1;
      }
    } else if (!exSet.has(startInfo.date)) {
      expanded.push({
        externalUid: baseUid + '_' + startInfo.date,
        kind: resolvedKind,
        date: startInfo.date,
        time: startInfo.time,
        title,
        location: ev.location || 'Field 1'
      });
    }
  });

  return expanded.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}
