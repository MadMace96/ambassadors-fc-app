import { EVAL_WINDOW_META } from '../constants.ts';
import { getRoleRubricCriteriaMap, getRoleRubricSections, isValidRubricRole, readRubricCellFromGroup } from '../positionalRubric.ts';
export { readRubricCellFromGroup };
import type { EvalNumericRating, EvalRating, EvalStreamKey, EvalTierKey, FormationSlot, RubricRole, ScoreGateState, SetPieceMap } from '../contracts.ts';
import { parseFlexibleDobInput } from './text.ts';

export function isNotObservedRating(val: unknown): boolean {
  return val === 'not_observed';
}

export function normalizeRubricScore(val: unknown): EvalNumericRating | null {
  if (val === 'not_observed') return null;
  if (val === 'below_standard') return 2;
  if (val === 'standard') return 5;
  if (val === 'exceeding') return 8;
  if (typeof val === 'number' && Number.isFinite(val)) {
    const rounded = Math.round(val);
    if (rounded >= 1 && rounded <= 9) return rounded as EvalNumericRating;
    return null;
  }
  if (typeof val === 'string' && /^[1-9]$/.test(val.trim())) {
    return Number(val.trim()) as EvalNumericRating;
  }
  return null;
}

export function getRubricTierKey(val: unknown): EvalTierKey | 'not_observed' | 'unrated' {
  if (isNotObservedRating(val)) return 'not_observed';
  const score = normalizeRubricScore(val);
  if (score === null) return 'unrated';
  if (score <= 3) return 'below_standard';
  if (score <= 6) return 'standard';
  return 'exceeding';
}

export function getRubricTierLabel(tier: EvalTierKey | 'not_observed' | 'unrated'): string {
  if (tier === 'not_observed') return 'N/A (Not Observed)';
  if (tier === 'below_standard') return 'Below Standard (1-3)';
  if (tier === 'standard') return 'Standard (4-6)';
  if (tier === 'exceeding') return 'Exceeding Standard (7-9)';
  return 'Unrated';
}

export function formatRubricRatingLabel(val: unknown): string {
  if (isNotObservedRating(val)) return 'N/A (Not Obs.)';
  const score = normalizeRubricScore(val);
  if (score === null) return 'Unrated';
  const tier = getRubricTierKey(score);
  const shortTier = tier === 'below_standard' ? 'Below Standard' : tier === 'standard' ? 'Standard' : 'Exceeding';
  return `${score}/9 (${shortTier})`;
}

export function countEvaluationNotObservedFields(evalDoc: unknown): number {
  if (!evalDoc || typeof evalDoc !== 'object') return 0;
  const doc = evalDoc as Record<string, any>;
  const role = typeof doc.rubricRole === 'string' ? doc.rubricRole : 'CM';
  let count = 0;
  getRubricSectionsForRole(role).forEach(sec => {
    const grp = (doc[sec.sectionKey] || {}) as Record<string, { rating?: unknown }>;
    sec.fields.forEach(f => {
      const cell = readRubricCellFromGroup(grp, f);
      if (isNotObservedRating(cell && cell.rating)) count++;
    });
  });
  return count;
}

export function computeEvaluationAverage(evalDoc: unknown): {
  avg: number;
  count: number;
  notObservedCount: number;
  tier: EvalTierKey;
} | null {
  if (!evalDoc || typeof evalDoc !== 'object') return null;
  const doc = evalDoc as Record<string, any>;
  const role = typeof doc.rubricRole === 'string' ? doc.rubricRole : 'CM';
  let sum = 0;
  let count = 0;
  let notObservedCount = 0;
  getRubricSectionsForRole(role).forEach(sec => {
    const grp = (doc[sec.sectionKey] || {}) as Record<string, { rating?: unknown }>;
    sec.fields.forEach(f => {
      const cell = readRubricCellFromGroup(grp, f);
      const rawRating = cell && cell.rating;
      if (isNotObservedRating(rawRating)) {
        notObservedCount++;
        return;
      }
      const s = normalizeRubricScore(rawRating);
      if (s !== null) {
        sum += s;
        count++;
      }
    });
  });
  if (count === 0) return null;
  const avg = Math.round((sum / count) * 10) / 10;
  const tier = avg <= 3.5 ? 'below_standard' : avg <= 6.5 ? 'standard' : 'exceeding';
  return { avg, count, notObservedCount, tier };
}

export function getRubricSectionsForRole(rubricRole: unknown) {
  return getRoleRubricSections(rubricRole);
}

export function getRubricRoleLabel(rubricRole: unknown): string {
  if (rubricRole === 'GK') return 'GK — Goalkeeper';
  if (rubricRole === 'CB') return 'CB — Center Back';
  if (rubricRole === 'FB') return 'FB — Fullback';
  if (rubricRole === 'CM') return 'CM — Central Midfielder';
  if (rubricRole === 'AM') return 'AM — Attacking Midfielder / Winger';
  if (rubricRole === 'ST') return 'ST — Striker / Forward';
  return String(rubricRole || 'CM');
}

export function resolveRubricRoleFromPositions(positions: unknown): RubricRole {
  const list = Array.isArray(positions) ? positions : [];
  for (const raw of list) {
    const tag = String(raw || '').toUpperCase().trim();
    if (tag === 'LCB' || tag === 'CB' || tag === 'RCB' || tag === 'DEF') return 'CB';
    if (tag === 'LB' || tag === 'LWB' || tag === 'RB' || tag === 'RWB' || tag === 'WB' || tag === 'FB') return 'FB';
    if (tag === 'CDM' || tag === 'LCM' || tag === 'CM' || tag === 'RCM' || tag === 'MID') return 'CM';
    if (tag === 'CAM' || tag === 'AM' || tag === 'LAM' || tag === 'RAM' || tag === 'LW' || tag === 'LM' || tag === 'RW' || tag === 'RM' || tag === 'W' || tag === 'WINGER') return 'AM';
    if (tag === 'LS' || tag === 'ST' || tag === 'RS' || tag === 'CF' || tag === 'FWD' || tag === 'STRIKER') return 'ST';
    if (tag === 'GK' || tag === 'KEEPER') return 'GK';
  }
  return 'CM';
}

export function createBlankEvaluationWindow(
  windowId: string,
  rubricRole: string,
  existingWin?: Record<string, unknown> | null
) {
  const role: RubricRole = isValidRubricRole(rubricRole) ? rubricRole : 'CM';
  const matrix = getRoleRubricCriteriaMap(role);
  const src = existingWin && typeof existingWin === 'object' ? existingWin : {};
  const validRating = (val: unknown): EvalRating =>
    val === 'not_observed' ? 'not_observed' : normalizeRubricScore(val);
  const stream: EvalStreamKey = src.stream === 'matchday' ? 'matchday' : 'training';
  const scoreGateState: ScoreGateState =
    src.scoreGateState === 'draft_gated' || src.scoreGateState === 'released_to_player'
      ? src.scoreGateState
      : stream === 'matchday'
        ? 'draft_gated'
        : 'released_to_player';

  const sameRoleInSrc = !src.rubricRole || src.rubricRole === role;

  const buildGroup = (sectionKey: 'technicalPrerequisite' | 'defendingPhase' | 'attackingPhase') => {
    const out: Record<string, { criterion: string; rating: EvalRating; note: string }> = {};
    const secDef = getRubricSectionsForRole(role).find(s => s.sectionKey === sectionKey);
    const rawGroup = src[sectionKey];
    const srcGroup = (rawGroup && typeof rawGroup === 'object' ? rawGroup : {}) as Record<string, Record<string, unknown>>;
    const matrixGroup = matrix[sectionKey] as Record<string, string>;
    (secDef ? secDef.fields : []).forEach(f => {
      const hasDirectKey = Boolean(srcGroup[f.key] && typeof srcGroup[f.key] === 'object');
      const item = readRubricCellFromGroup(srcGroup, f) || {};
      out[f.key] = {
        criterion: (hasDirectKey && sameRoleInSrc && typeof item.criterion === 'string' && item.criterion.trim())
          ? item.criterion
          : (matrixGroup[f.key] || ''),
        rating: validRating(item.rating),
        note: typeof item.note === 'string' ? item.note : ''
      };
    });
    return out;
  };

  return {
    windowId,
    seasonYear: typeof src.seasonYear === 'string' && src.seasonYear.trim() ? src.seasonYear : '2026-2027',
    rubricRole: role,
    stream,
    scoreGateState,
    status: src.status === 'completed' ? 'completed' : 'draft',
    technicalPrerequisite: buildGroup('technicalPrerequisite'),
    defendingPhase: buildGroup('defendingPhase'),
    attackingPhase: buildGroup('attackingPhase'),
    evaluatedByName: typeof src.evaluatedByName === 'string' ? src.evaluatedByName : '',
    evaluatedAt: typeof src.evaluatedAt === 'string' ? src.evaluatedAt : '',
    updatedAt: Number(src.updatedAt || 0)
  };
}

export function countEvaluationRatedFields(evalDoc: unknown): number {
  if (!evalDoc || typeof evalDoc !== 'object') return 0;
  const doc = evalDoc as Record<string, any>;
  const role = typeof doc.rubricRole === 'string' ? doc.rubricRole : 'CM';
  let count = 0;
  getRubricSectionsForRole(role).forEach(sec => {
    const grp = (doc[sec.sectionKey] || {}) as Record<string, { rating?: unknown }>;
    sec.fields.forEach(f => {
      const cell = readRubricCellFromGroup(grp, f);
      const r = cell && cell.rating;
      if (normalizeRubricScore(r) !== null) count++;
    });
  });
  return count;
}

export function isTrainOnlyPositionToken(pos: unknown): boolean {
  return /^train[\s_-]?only$/i.test(String(pos || '').trim());
}

export function isTrainOnlyPlayer(player: unknown): boolean {
  if (!player || typeof player !== 'object') return false;
  const p = player as Record<string, any>;
  if (Boolean(p.trainOnly)) return true;
  return Array.isArray(p.positions) && p.positions.some(isTrainOnlyPositionToken);
}

export function normalizePlayerAttendanceModel<T extends Record<string, any>>(p: T): T {
  if (!p) return p;
  const player = p as Record<string, any>;
  if (!player.attendanceStatus) {
    player.attendanceStatus = player.present === false ? 'unexcused' : 'present';
  }
  player.present = player.attendanceStatus === 'present';
  if (typeof player.absenceReason !== 'string') player.absenceReason = '';
  if (!Array.isArray(player.attendanceHistory)) player.attendanceHistory = [];
  if (player.jerseyNumber == null) player.jerseyNumber = '';
  player.jerseyNumber = String(player.jerseyNumber).replace(/^#/, '').trim();
  if (typeof player.preferredFoot !== 'string') player.preferredFoot = '';
  if (!['fit', 'limited', 'injured', 'out_of_town'].includes(player.fitnessStatus)) {
    player.fitnessStatus = 'fit';
  }
  if (typeof player.dob !== 'string') player.dob = '';
  if (typeof player.school !== 'string') player.school = '';
  if (typeof player.grade !== 'string') player.grade = '';
  if (typeof player.fitnessNote !== 'string') player.fitnessNote = '';
  if (typeof player.superpowers !== 'string') player.superpowers = '';
  if (typeof player.nextLevelFocus !== 'string') player.nextLevelFocus = '';
  if (!Array.isArray(player.developmentGoals)) player.developmentGoals = [];
  if (!Array.isArray(player.feedbackLog)) player.feedbackLog = [];
  const hadTrainOnlyPos = Array.isArray(player.positions)
    ? player.positions.some(isTrainOnlyPositionToken)
    : false;
  if (Array.isArray(player.positions)) {
    player.positions = Array.from(new Set(
      player.positions
        .map((pos: unknown) => String(pos || '').trim().toUpperCase())
        .filter((pos: string) => Boolean(pos) && !isTrainOnlyPositionToken(pos))
    ));
  }
  const depthRec = p as Record<string, any>;
  if (!depthRec.depthRankings || typeof depthRec.depthRankings !== 'object') {
    depthRec.depthRankings = {};
  } else {
    const cleanDepth: Record<string, number> = {};
    Object.entries(depthRec.depthRankings).forEach(([k, v]) => {
      const n = Number(v);
      const posK = String(k || '').trim().toUpperCase();
      if (posK && Number.isFinite(n) && n >= 1) cleanDepth[posK] = Math.floor(n);
    });
    depthRec.depthRankings = cleanDepth;
  }
  if (!isValidRubricRole(player.rubricRole)) {
    player.rubricRole = resolveRubricRoleFromPositions(player.positions);
  }
  if (!player.playerIdentityId || !String(player.playerIdentityId).trim()) {
    const slugN = String(player.name || 'player').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'player';
    player.playerIdentityId = String(player.id || ('pid_' + slugN + '_' + Math.random().toString(36).slice(2, 6)));
  }
  player.isCallUp = Boolean(player.isCallUp);
  player.trainOnly = Boolean(player.trainOnly) || hadTrainOnlyPos;
  if (typeof player.homeTeam !== 'string') player.homeTeam = '';
  if (!player.evaluations || typeof player.evaluations !== 'object') {
    player.evaluations = {};
  }
  if (!Array.isArray(player.veoClips)) {
    player.veoClips = [];
  } else {
    player.veoClips = player.veoClips
      .filter((c: any) => c && typeof c === 'object' && /^https:\/\/app\.veo\.co\/.+/i.test(String(c.veoUrl || '').trim()))
      .map((c: any) => ({
        id: c.id || ('veo_' + Date.now()),
        title: String(c.title || 'Match Clip').trim(),
        category: c.category === 'tactical' ? 'tactical' : 'technical',
        subSkillTag: String(c.subSkillTag || '').trim(),
        phase: ['defending', 'attacking', 'transition'].includes(c.phase) ? c.phase : 'defending',
        clipType: c.clipType === 'target_benchmark' ? 'target_benchmark' : 'current_baseline',
        veoUrl: String(c.veoUrl || '').trim(),
        matchDate: String(c.matchDate || '').trim(),
        coachingCue: String(c.coachingCue || '').trim(),
        linkedWindowId: ['session_1', 'session_2', 'session_3'].includes(c.linkedWindowId) ? c.linkedWindowId : null,
        addedByName: String(c.addedByName || 'Coach'),
        createdAt: Number(c.createdAt || Date.now())
      }));
  }
  return p;
}

export function getFitnessStatusLabel(status: unknown): string {
  if (status === 'limited') return 'Limited / Returning';
  if (status === 'injured') return 'Injured';
  if (status === 'out_of_town') return 'Out of Town';
  return 'Fit / Full Go';
}

export function getPlayerReviewReadiness(player: Record<string, any> | null | undefined) {
  const evals = (player && player.evaluations && typeof player.evaluations === 'object') ? player.evaluations : {};
  let completedCount = 0;
  let latestRatedWin: any = null;
  let belowStandardCount = 0;
  EVAL_WINDOW_META.forEach(w => {
    const doc = evals[w.id];
    if (doc && (countEvaluationRatedFields(doc) > 0 || countEvaluationNotObservedFields(doc) > 0)) {
      completedCount++;
      latestRatedWin = doc;
    }
  });
  let latestAvgScore: number | null = null;
  if (latestRatedWin) {
    const role = latestRatedWin.rubricRole || resolveRubricRoleFromPositions(player?.positions);
    getRubricSectionsForRole(role).forEach(sec => {
      const grp = latestRatedWin[sec.sectionKey] || {};
      sec.fields.forEach(f => {
        const cell = readRubricCellFromGroup(grp, f);
        if (cell && getRubricTierKey(cell.rating) === 'below_standard') belowStandardCount++;
      });
    });
    const avgInfo = computeEvaluationAverage(latestRatedWin);
    latestAvgScore = avgInfo ? avgInfo.avg : null;
  }
  const totalWindows = EVAL_WINDOW_META.length;
  return {
    completedCount,
    totalWindows,
    hasAnyReview: completedCount > 0,
    isFullyReviewed: completedCount >= totalWindows,
    belowStandardCount,
    latestAvgScore,
    pillClass: completedCount === 0 ? 'review-none' : (completedCount >= totalWindows ? 'review-complete' : 'review-partial'),
    label: completedCount + '/' + totalWindows + ' Reviews' + (latestAvgScore !== null ? ' · ' + latestAvgScore.toFixed(1) + '/9' : '')
  };
}

export function mapPositionToColumnKey(positions: unknown): string {
  const list = Array.isArray(positions) ? positions : [];
  for (const raw of list) {
    const p = String(raw || '').toUpperCase().trim();
    if (p === 'GK' || p === 'KEEPER') return 'GK';
    if (p === 'CB' || p === 'LCB' || p === 'RCB' || p === 'DEF') return 'CB';
    if (p === 'WB' || p === 'LWB' || p === 'RWB' || p === 'LB' || p === 'RB') return 'WB';
    if (p === 'CM' || p === 'LCM' || p === 'RCM' || p === 'CDM' || p === 'MID') return 'CM';
    if (p === 'AM' || p === 'CAM' || p === 'LAM' || p === 'RAM' || p === 'LM' || p === 'RM' || p === 'LW' || p === 'RW' || p === 'W' || p === 'WINGER') return 'AM';
    if (p === 'ST' || p === 'LS' || p === 'RS' || p === 'CF' || p === 'FWD' || p === 'STRIKER') return 'ST';
  }
  return 'UNASSIGNED';
}

const ROSTER_POS_TOKEN_REGEX =
  /^(GK|CB|LCB|RCB|LB|RB|LWB|RWB|WB|FB|CDM|CM|LCM|RCM|CAM|AM|LAM|RAM|LM|RM|LW|RW|W|CF|ST|LS|RS|DEF|MID|FWD|WINGER|STRIKER|KEEPER)$/i;

function isRosterPositionCell(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  const parts = s.split(/[,/|&]+/).map(t => t.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every(tok => ROSTER_POS_TOKEN_REGEX.test(tok) || isTrainOnlyPositionToken(tok));
}

function parseRosterPositionCell(raw: string): { positions: string[]; trainOnly: boolean; jerseyFromPos: string } {
  const tokens = String(raw || '')
    .split(/[,/|&]+/)
    .map(p => p.trim())
    .filter(Boolean);
  const positions: string[] = [];
  let trainOnly = false;
  let jerseyFromPos = '';
  tokens.forEach(tok => {
    const numTok = tok.match(/^#?(\d{1,3})$/);
    if (numTok) {
      if (!jerseyFromPos) jerseyFromPos = numTok[1];
    } else if (isTrainOnlyPositionToken(tok)) {
      trainOnly = true;
    } else {
      positions.push(tok.toUpperCase());
    }
  });
  return { positions, trainOnly, jerseyFromPos };
}

function normalizeRosterFootToken(raw: string): string {
  const clean = String(raw || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'right' || clean === 'rightfooted' || clean === 'rf') return 'Right';
  if (clean === 'left' || clean === 'leftfooted' || clean === 'lf') return 'Left';
  if (clean === 'twofooted' || clean === 'both' || clean === '2f') return 'Two-Footed';
  return '';
}

function isGradeCellToken(raw: string): boolean {
  return /^(?:k|kindergarten|(?:[1-9]|1[0-2])(?:st|nd|rd|th)?)$/i.test(String(raw || '').trim());
}

function isStatusBoilerplateToken(raw: string): boolean {
  return /^(current|active|roster|returning|new)$/i.test(String(raw || '').trim());
}

function hasTrainOnlyPhrase(raw: string): boolean {
  return /\btrain[\s_-]*only\b/i.test(String(raw || '').trim());
}

type SpreadsheetHeaderMap = {
  jersey?: number;
  first?: number;
  last?: number;
  name?: number;
  positions?: number;
  school?: number;
  dob?: number;
  grade?: number;
  foot?: number;
  status?: number;
};

function detectSpreadsheetHeaderMap(cells: string[]): SpreadsheetHeaderMap | null {
  if (!Array.isArray(cells) || cells.length < 2) return null;
  const map: SpreadsheetHeaderMap = {};
  let matchCount = 0;

  cells.forEach((rawCell, idx) => {
    const norm = String(rawCell || '').toLowerCase().replace(/[^a-z0-9#]+/g, ' ').trim();
    if (!norm) return;
    if (map.jersey == null && /^(#|jersey|jersey #|jersey num|jersey number|no|num|number)$/.test(norm)) {
      map.jersey = idx;
      matchCount++;
    } else if (map.first == null && /^(first|first name|fname)$/.test(norm)) {
      map.first = idx;
      matchCount++;
    } else if (map.last == null && /^(last|last name|lname|surname)$/.test(norm)) {
      map.last = idx;
      matchCount++;
    } else if (map.name == null && /^(player|player name|full name|name)$/.test(norm)) {
      map.name = idx;
      matchCount++;
    } else if (map.positions == null && /^(pos|position|positions|position s)$/.test(norm)) {
      map.positions = idx;
      matchCount++;
    } else if (map.school == null && /^(school|high school|middle school)$/.test(norm)) {
      map.school = idx;
      matchCount++;
    } else if (map.dob == null && /^(dob|date of birth|birth date|birthdate|birth year|dob birth year)$/.test(norm)) {
      map.dob = idx;
      matchCount++;
    } else if (map.grade == null && /^(grade|yr|class|school grade)$/.test(norm)) {
      map.grade = idx;
      matchCount++;
    } else if (map.foot == null && /^(foot|preferred foot|pref foot)$/.test(norm)) {
      map.foot = idx;
      matchCount++;
    } else if (map.status == null && /^(status|notes|status notes|availability|train only)$/.test(norm)) {
      map.status = idx;
      matchCount++;
    }
  });

  const hasNameCol = map.name != null || map.first != null || map.last != null;
  if (matchCount >= 2 && (hasNameCol || matchCount >= 3)) {
    return map;
  }
  return null;
}

function buildParsedPlayerRecord(fields: {
  name: string;
  jerseyNumber?: string;
  positions?: string[];
  school?: string;
  dob?: string;
  grade?: string;
  preferredFoot?: string;
  trainOnly?: boolean;
  fitnessNote?: string;
}) {
  const cleanName = String(fields.name || '').replace(/\s+/g, ' ').trim();
  if (!cleanName) return null;
  return normalizePlayerAttendanceModel({
    id: 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    name: cleanName,
    jerseyNumber: String(fields.jerseyNumber || '').replace(/^#/, '').trim(),
    positions: Array.isArray(fields.positions) ? fields.positions : [],
    school: String(fields.school || '').replace(/\s+/g, ' ').trim(),
    dob: String(fields.dob || '').trim(),
    grade: String(fields.grade || '').replace(/\s+/g, ' ').trim(),
    preferredFoot: String(fields.preferredFoot || '').trim(),
    trainOnly: Boolean(fields.trainOnly),
    fitnessNote: String(fields.fitnessNote || '').trim(),
    present: true,
    attendanceStatus: 'present',
    absenceReason: '',
    attendanceHistory: [],
    updatedAt: Date.now()
  });
}

function parseSpreadsheetCellsWithHeader(cells: string[], headerMap: SpreadsheetHeaderMap) {
  const getCell = (idx?: number) => (idx != null && idx >= 0 && idx < cells.length ? String(cells[idx] || '').trim() : '');
  const rawJersey = getCell(headerMap.jersey);
  let jerseyNumber = /^#?\d{1,3}$/.test(rawJersey) ? rawJersey.replace(/^#/, '') : '';

  let name = '';
  if (headerMap.first != null || headerMap.last != null) {
    name = [getCell(headerMap.first), getCell(headerMap.last)].filter(Boolean).join(' ');
  }
  if (!name && headerMap.name != null) {
    name = getCell(headerMap.name);
  }
  if (!name) return null;

  const posParsed = parseRosterPositionCell(getCell(headerMap.positions));
  if (!jerseyNumber && posParsed.jerseyFromPos) jerseyNumber = posParsed.jerseyFromPos;

  const school = getCell(headerMap.school);
  const dob = parseFlexibleDobInput(getCell(headerMap.dob)) || '';
  const grade = getCell(headerMap.grade);
  const preferredFoot = normalizeRosterFootToken(getCell(headerMap.foot));
  const statusRaw = getCell(headerMap.status);
  const trainOnly = posParsed.trainOnly || hasTrainOnlyPhrase(statusRaw);
  const fitnessNote = statusRaw && !isStatusBoilerplateToken(statusRaw) ? statusRaw : '';

  return buildParsedPlayerRecord({
    name,
    jerseyNumber,
    positions: posParsed.positions,
    school,
    dob,
    grade,
    preferredFoot,
    trainOnly,
    fitnessNote
  });
}

function parseSpreadsheetCellsSmart(cells: string[], assumeLeadingJerseyCol = false) {
  if (!Array.isArray(cells) || cells.every(c => !c)) return null;

  let jerseyNumber = '';
  let startIdx = 0;

  const firstCell = cells[0] || '';
  if (/^#?\d{1,3}$/.test(firstCell)) {
    jerseyNumber = firstCell.replace(/^#/, '');
    startIdx = 1;
  } else if (firstCell === '' && (assumeLeadingJerseyCol || cells.length >= 3)) {
    startIdx = 1;
  }

  while (startIdx < cells.length && !cells[startIdx]) {
    startIdx++;
  }
  if (startIdx >= cells.length) return null;

  const c0 = cells[startIdx] || '';
  const c1 = startIdx + 1 < cells.length ? (cells[startIdx + 1] || '') : '';
  const c1IsNonName =
    !c1 ||
    isRosterPositionCell(c1) ||
    Boolean(parseFlexibleDobInput(c1)) ||
    isGradeCellToken(c1) ||
    /^#?\d{1,3}$/.test(c1) ||
    Boolean(normalizeRosterFootToken(c1)) ||
    isStatusBoilerplateToken(c1) ||
    hasTrainOnlyPhrase(c1);

  let name = c0;
  let restStartIdx = startIdx + 1;
  if (c1 && !c0.includes(' ') && !c1IsNonName) {
    name = c0 + ' ' + c1;
    restStartIdx = startIdx + 2;
  }

  if (!jerseyNumber && name) {
    const trailingNumMatch = name.match(/^(.*?)\s*#(\d{1,3})$/);
    if (trailingNumMatch && trailingNumMatch[1].trim()) {
      name = trailingNumMatch[1].trim();
      jerseyNumber = trailingNumMatch[2];
    }
  }

  let positions: string[] = [];
  let positionsSet = false;
  let trainOnly = false;
  let school = '';
  let dob = '';
  let grade = '';
  let preferredFoot = '';
  let fitnessNote = '';

  const rest = cells.slice(restStartIdx);
  for (let i = 0; i < rest.length; i++) {
    const cell = rest[i];
    if (!cell) continue;

    const dobMatch = !dob ? parseFlexibleDobInput(cell) : null;
    if (dobMatch) {
      dob = dobMatch;
      continue;
    }

    if (!positionsSet && isRosterPositionCell(cell)) {
      const posParsed = parseRosterPositionCell(cell);
      positions = posParsed.positions;
      if (posParsed.trainOnly) trainOnly = true;
      if (!jerseyNumber && posParsed.jerseyFromPos) jerseyNumber = posParsed.jerseyFromPos;
      positionsSet = true;
      continue;
    }

    if (/^#\d{1,3}$/.test(cell) && !jerseyNumber) {
      jerseyNumber = cell.replace(/^#/, '');
      continue;
    }

    if (!grade && isGradeCellToken(cell)) {
      grade = cell;
      continue;
    }

    if (!jerseyNumber && /^\d{1,3}$/.test(cell)) {
      jerseyNumber = cell;
      continue;
    }

    const footNorm = !preferredFoot ? normalizeRosterFootToken(cell) : '';
    if (footNorm) {
      preferredFoot = footNorm;
      continue;
    }

    if (hasTrainOnlyPhrase(cell)) {
      trainOnly = true;
      if (!fitnessNote) fitnessNote = cell;
      continue;
    }

    if (isStatusBoilerplateToken(cell)) {
      continue;
    }

    if (!school) {
      school = cell;
      continue;
    }

    if (!fitnessNote) {
      fitnessNote = cell;
    }
  }

  return buildParsedPlayerRecord({
    name,
    jerseyNumber,
    positions,
    school,
    dob,
    grade,
    preferredFoot,
    trainOnly,
    fitnessNote
  });
}

export function parseSingleRosterEntry(entry: unknown, options?: { headerMap?: SpreadsheetHeaderMap | null; assumeLeadingJerseyCol?: boolean }) {
  const rawStr = String(entry || '').replace(/\r/g, '');
  if (!rawStr.trim()) return null;

  if (rawStr.includes('\t')) {
    const cells = rawStr.split('\t').map(c => c.trim());
    if (options && options.headerMap) {
      return parseSpreadsheetCellsWithHeader(cells, options.headerMap);
    }
    if (detectSpreadsheetHeaderMap(cells)) return null;
    return parseSpreadsheetCellsSmart(cells, Boolean(options && options.assumeLeadingJerseyCol));
  }

  let line = rawStr.trim().replace(/^[-*•]\s*/, '').trim();
  if (!line) return null;

  if (line.includes(',')) {
    const commaCells = line.split(',').map(c => c.trim());
    const looksLikeSpreadsheetCsv =
      commaCells.length >= 4 &&
      commaCells.some(c => Boolean(parseFlexibleDobInput(c)) || isGradeCellToken(c));
    if (looksLikeSpreadsheetCsv) {
      if (detectSpreadsheetHeaderMap(commaCells)) return null;
      return parseSpreadsheetCellsSmart(commaCells, false);
    }
  }

  let jerseyNumber = '';
  const hashPrefixMatch = line.match(/^#(\d{1,3})(?:\s*[.):\-–—,|]\s*|\s+)(.+)$/);
  if (hashPrefixMatch) {
    jerseyNumber = hashPrefixMatch[1];
    line = hashPrefixMatch[2].trim();
  } else {
    const numPrefixMatch = line.match(/^(\d{1,3})(?:\s*[-–—:|,]\s*|\s+)(.+)$/);
    if (numPrefixMatch) {
      jerseyNumber = numPrefixMatch[1];
      line = numPrefixMatch[2].trim();
    } else {
      line = line.replace(/^\d+[.)]\s+/, '').trim();
    }
  }
  if (!line) return null;

  let name = line;
  let posRaw = '';

  if (/\(([^)]+)\)\s*$/.test(line)) {
    const m = line.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    if (m) {
      name = (m[1] || '').trim();
      posRaw = (m[2] || '').trim();
    }
  } else if (/\s+[-–—:|]\s+/.test(line) || /:\s*/.test(line)) {
    const parts = line.split(/\s+[-–—:|]\s+|:\s*/);
    name = (parts[0] || '').trim();
    posRaw = parts.slice(1).join(',').trim();
  } else if (line.includes(',')) {
    const commaParts = line.split(',').map(c => c.trim()).filter(Boolean);
    name = commaParts[0] || '';
    posRaw = commaParts.slice(1).join(',');
  } else {
    const words = line.split(/\s+/);
    const trailingPos: string[] = [];
    while (words.length > 1 && ROSTER_POS_TOKEN_REGEX.test(words[words.length - 1].replace(/[/|&]/g, ''))) {
      const pop = words.pop();
      if (pop) trailingPos.unshift(pop);
    }
    if (trailingPos.length > 0) {
      name = words.join(' ');
      posRaw = trailingPos.join(',');
    }
  }

  if (!jerseyNumber && name) {
    const trailingNumMatch = name.match(/^(.*?)\s*#(\d{1,3})$/);
    if (trailingNumMatch && trailingNumMatch[1].trim()) {
      name = trailingNumMatch[1].trim();
      jerseyNumber = trailingNumMatch[2];
    }
  }

  const posParsed = parseRosterPositionCell(posRaw);
  if (!jerseyNumber && posParsed.jerseyFromPos) {
    jerseyNumber = posParsed.jerseyFromPos;
  }

  return buildParsedPlayerRecord({
    name,
    jerseyNumber,
    positions: posParsed.positions,
    trainOnly: posParsed.trainOnly
  });
}

export function parseBulkRosterEntries(rawText: string) {
  const rawLines = String(rawText || '').replace(/\r/g, '').split('\n');
  const expandedLines: string[] = [];
  rawLines.forEach(line => {
    if (!line.trim()) return;
    if (line.includes('\t')) {
      expandedLines.push(line);
    } else {
      line.split(';').forEach(seg => {
        if (seg.trim()) expandedLines.push(seg);
      });
    }
  });
  if (expandedLines.length === 0) return [];

  const firstCells = expandedLines[0].includes('\t')
    ? expandedLines[0].split('\t').map(c => c.trim())
    : expandedLines[0].includes(',')
      ? expandedLines[0].split(',').map(c => c.trim())
      : [];
  const headerMap = detectSpreadsheetHeaderMap(firstCells);
  const startLineIdx = headerMap ? 1 : 0;

  const dataLines = expandedLines.slice(startLineIdx);
  const tabRows = dataLines.filter(l => l.includes('\t')).map(l => l.split('\t').map(c => c.trim()));
  const assumeLeadingJerseyCol =
    !headerMap &&
    tabRows.length >= 2 &&
    tabRows.some(cells => /^#?\d{1,3}$/.test(cells[0] || ''));

  const out: any[] = [];
  dataLines.forEach(line => {
    const parsed = parseSingleRosterEntry(line, { headerMap, assumeLeadingJerseyCol });
    if (parsed) out.push(parsed);
  });
  return out;
}

export function getSlotCanonicalRoleGroup(slotPos: unknown): string {
  const p = String(slotPos || '').toUpperCase().trim();
  if (p === 'GK') return 'GK';
  if (p === 'CB' || p === 'LCB' || p === 'RCB') return 'CB';
  if (p === 'LB' || p === 'RB' || p === 'LWB' || p === 'RWB' || p === 'WB') return 'WB';
  if (p === 'CM' || p === 'LCM' || p === 'RCM' || p === 'CDM') return 'CM';
  if (p === 'AM' || p === 'CAM' || p === 'LAM' || p === 'RAM' || p === 'LM' || p === 'RM' || p === 'LW' || p === 'RW') return 'AM';
  if (p === 'ST' || p === 'LS' || p === 'RS' || p === 'CF') return 'ST';
  return 'CM';
}

export function normalizePlayerPosToken(rawPos: unknown): string {
  const p = String(rawPos || '').toUpperCase().trim();
  if (p === 'GK' || p === 'KEEPER') return 'GK';
  if (p === 'CB' || p === 'LCB' || p === 'RCB' || p === 'DEF') return 'CB';
  if (p === 'WB' || p === 'LWB' || p === 'RWB' || p === 'LB' || p === 'RB') return 'WB';
  if (p === 'CM' || p === 'LCM' || p === 'RCM' || p === 'CDM' || p === 'MID') return 'CM';
  if (p === 'AM' || p === 'CAM' || p === 'LAM' || p === 'RAM' || p === 'LM' || p === 'RM' || p === 'LW' || p === 'RW' || p === 'W' || p === 'WINGER') return 'AM';
  if (p === 'ST' || p === 'LS' || p === 'RS' || p === 'CF' || p === 'FWD' || p === 'STRIKER') return 'ST';
  return '';
}

export function doesPosMatchExactChannel(playerTag: unknown, slotPos: unknown): boolean {
  const pTag = String(playerTag || '').toUpperCase().trim();
  const sTag = String(slotPos || '').toUpperCase().trim();
  if (!pTag || !sTag) return false;
  if (pTag === sTag) return true;
  const CHANNEL_ALIASES: Record<string, string[]> = {
    LB: ['LWB'],
    LWB: ['LB'],
    RB: ['RWB'],
    RWB: ['RB'],
    LM: ['LAM', 'LW'],
    LW: ['LAM', 'LM'],
    LAM: ['LM', 'LW'],
    RM: ['RAM', 'RW'],
    RW: ['RAM', 'RM'],
    RAM: ['RM', 'RW'],
    ST: ['CF'],
    CF: ['ST'],
    CAM: ['AM'],
    AM: ['CAM']
  };
  return Array.isArray(CHANNEL_ALIASES[sTag]) && CHANNEL_ALIASES[sTag].includes(pTag);
}

export function assignPlayersToSlotsByPosition(
  slots: FormationSlot[],
  candidatePlayers: Array<{ name: string; positions?: string[]; depthRankings?: Record<string, number> }>
): void {
  if (!Array.isArray(slots) || slots.length === 0) return;
  slots.forEach(s => { s.playerName = ''; });
  const pool = Array.isArray(candidatePlayers) ? candidatePlayers.filter(p => p && p.name) : [];
  if (pool.length === 0) return;

  const usedNames = new Set<string>();
  const getDepthRank = (p: { positions?: string[]; depthRankings?: Record<string, number> }, slotPos: string): number => {
    const map = p.depthRankings && typeof p.depthRankings === 'object' ? p.depthRankings : null;
    if (!map) return 999;
    const sUp = String(slotPos || '').trim().toUpperCase();
    if (Number.isFinite(Number(map[sUp])) && Number(map[sUp]) >= 1) return Math.floor(Number(map[sUp]));
    for (const [k, v] of Object.entries(map)) {
      if (doesPosMatchExactChannel(k, sUp) && Number.isFinite(Number(v)) && Number(v) >= 1) return Math.floor(Number(v));
    }
    const slotGroup = getSlotCanonicalRoleGroup(sUp);
    for (const [k, v] of Object.entries(map)) {
      if (normalizePlayerPosToken(k) === slotGroup && Number.isFinite(Number(v)) && Number(v) >= 1) {
        return 100 + Math.floor(Number(v));
      }
    }
    return 999;
  };
  const pickBest = (slotPos: string, pred: (p: typeof pool[number]) => boolean) => {
    const matches = pool.filter(p => !usedNames.has(p.name) && pred(p));
    if (matches.length === 0) return undefined;
    matches.sort((a, b) => getDepthRank(a, slotPos) - getDepthRank(b, slotPos));
    return matches[0];
  };

  // Pass 0: Staff-ranked #1 then #2 players (resolving exact side/channel matches before generic role-group matches)
  [1, 2].forEach(targetRank => {
    slots.forEach(slot => {
      if (slot.playerName) return;
      const rankedPool = pool.filter(p => !usedNames.has(p.name) && getDepthRank(p, slot.pos) === targetRank);
      if (rankedPool.length === 0) return;
      const rankedMatch =
        rankedPool.find(p => doesPosMatchExactChannel(Array.isArray(p.positions) ? p.positions[0] : '', slot.pos)) ||
        rankedPool.find(p => (Array.isArray(p.positions) ? p.positions : []).some(t => doesPosMatchExactChannel(t, slot.pos))) ||
        rankedPool.find(p => normalizePlayerPosToken(Array.isArray(p.positions) ? p.positions[0] : '') === getSlotCanonicalRoleGroup(slot.pos)) ||
        rankedPool.find(p => (Array.isArray(p.positions) ? p.positions : []).some(t => normalizePlayerPosToken(t) === getSlotCanonicalRoleGroup(slot.pos)));
      if (rankedMatch) {
        slot.playerName = rankedMatch.name;
        usedNames.add(rankedMatch.name);
      }
    });
  });

  // Pass 1..4: Exact Side/Channel -> Primary Role Group -> Any Role Group, sorted by depth chart rank
  const passes: Array<(slotPos: string, p: typeof pool[number]) => boolean> = [
    (sPos, p) => doesPosMatchExactChannel(Array.isArray(p.positions) ? p.positions[0] : '', sPos),
    (sPos, p) => (Array.isArray(p.positions) ? p.positions : []).some(tag => doesPosMatchExactChannel(tag, sPos)),
    (sPos, p) => (Array.isArray(p.positions) && p.positions[0] ? normalizePlayerPosToken(p.positions[0]) : '') === getSlotCanonicalRoleGroup(sPos),
    (sPos, p) => (Array.isArray(p.positions) ? p.positions : []).map(normalizePlayerPosToken).includes(getSlotCanonicalRoleGroup(sPos))
  ];
  passes.forEach(pred => {
    slots.forEach(slot => {
      if (slot.playerName) return;
      const match = pickBest(slot.pos, p => pred(slot.pos, p));
      if (match) { slot.playerName = match.name; usedNames.add(match.name); }
    });
  });

  const ADJACENT_ROLES: Record<string, string[]> = {
    GK: [], CB: ['WB', 'CM'], WB: ['CB', 'AM', 'CM'], CM: ['AM', 'CB', 'WB'], AM: ['ST', 'CM', 'WB'], ST: ['AM', 'CM']
  };
  slots.forEach(slot => {
    if (slot.playerName) return;
    const compat = ADJACENT_ROLES[getSlotCanonicalRoleGroup(slot.pos)] || [];
    const match = compat.length ? pickBest(slot.pos, p => (p.positions || []).map(normalizePlayerPosToken).some(g => compat.includes(g))) : undefined;
    if (match) { slot.playerName = match.name; usedNames.add(match.name); }
  });
  slots.forEach(slot => {
    if (slot.playerName) return;
    const match = pickBest(slot.pos, () => true);
    if (match) { slot.playerName = match.name; usedNames.add(match.name); }
  });
}

export function createDefaultSetPieces(): SetPieceMap {
  return {
    att_corner: { primaryTaker: '', backupTaker: '', targetRoles: '', notes: '', pins: [] },
    def_corner: { primaryTaker: '', backupTaker: '', targetRoles: '', notes: '', pins: [] },
    free_kick: { primaryTaker: '', backupTaker: '', targetRoles: '', notes: '', pins: [] },
    throw_in: { primaryTaker: '', backupTaker: '', targetRoles: '', notes: '', pins: [] }
  };
}

export function normalizeGameSetPieces(raw: unknown): SetPieceMap {
  const base = createDefaultSetPieces();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Record<string, Record<string, any>>;
  (['att_corner', 'def_corner', 'free_kick', 'throw_in'] as const).forEach(k => {
    if (src[k] && typeof src[k] === 'object') {
      base[k] = {
        primaryTaker: String(src[k].primaryTaker || ''),
        backupTaker: String(src[k].backupTaker || ''),
        targetRoles: String(src[k].targetRoles || ''),
        notes: String(src[k].notes || ''),
        pins: Array.isArray(src[k].pins)
          ? src[k].pins.map((pt: any) => ({
              x: Number(pt.x) || 50,
              y: Number(pt.y) || 25,
              label: String(pt.label || 'Zone')
            }))
          : []
      };
    }
  });
  return base;
}
