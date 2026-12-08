import {
  EVAL_RUBRIC_SECTIONS,
  EVAL_WINDOW_META,
  GK_EVAL_RUBRIC_SECTIONS,
  RUBRIC_MATRIX
} from '../constants.ts';
import type {
  EvalNumericRating,
  EvalRating,
  EvalStreamKey,
  EvalTierKey,
  FormationSlot,
  RubricRole,
  ScoreGateState,
  SetPieceMap
} from '../contracts.ts';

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
      if (isNotObservedRating(grp[f.key] && grp[f.key].rating)) count++;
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
      const rawRating = grp[f.key] && grp[f.key].rating;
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
  return rubricRole === 'GK' ? GK_EVAL_RUBRIC_SECTIONS : EVAL_RUBRIC_SECTIONS;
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
    if (tag === 'CAM' || tag === 'AM' || tag === 'LW' || tag === 'LM' || tag === 'RW' || tag === 'RM' || tag === 'W' || tag === 'WINGER') return 'AM';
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
  const role: RubricRole = (rubricRole && rubricRole in RUBRIC_MATRIX) ? (rubricRole as RubricRole) : 'CM';
  const matrix = RUBRIC_MATRIX[role];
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
      const item = srcGroup[f.key] && typeof srcGroup[f.key] === 'object' ? srcGroup[f.key] : {};
      out[f.key] = {
        criterion: (sameRoleInSrc && typeof item.criterion === 'string' && item.criterion.trim())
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
      const r = grp[f.key] && grp[f.key].rating;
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
        .map((pos: unknown) => {
          const up = String(pos || '').trim().toUpperCase();
          if (up === 'LWB') return 'LB';
          if (up === 'RWB') return 'RB';
          return up;
        })
        .filter((pos: string) => Boolean(pos) && !isTrainOnlyPositionToken(pos))
    ));
  }
  if (!player.rubricRole || !(player.rubricRole in RUBRIC_MATRIX)) {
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
        addedByName: String(c.addedByName || 'AFC Staff'),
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
        if (grp[f.key] && getRubricTierKey(grp[f.key].rating) === 'below_standard') belowStandardCount++;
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
    if (p === 'AM' || p === 'CAM' || p === 'LM' || p === 'RM' || p === 'LW' || p === 'RW' || p === 'W' || p === 'WINGER') return 'AM';
    if (p === 'ST' || p === 'LS' || p === 'RS' || p === 'CF' || p === 'FWD' || p === 'STRIKER') return 'ST';
  }
  return 'UNASSIGNED';
}

export function parseSingleRosterEntry(entry: unknown) {
  let line = String(entry || '').trim();
  if (!line) return null;
  let jerseyNumber = '';
  line = line.replace(/^[-*•]\s*/, '').trim();

  const hashPrefixMatch = line.match(/^#(\d{1,3})(?:\s*[.):\-–—,|]\s*|\s+)(.+)$/);
  if (hashPrefixMatch) {
    jerseyNumber = hashPrefixMatch[1];
    line = hashPrefixMatch[2].trim();
  } else {
    const numPrefixMatch = line.match(/^(\d{1,3})(?:\t|\s*[-–—:|,]\s*|\s+)(.+)$/);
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
  const POS_TOKEN_REGEX = /^(GK|CB|LCB|RCB|LB|RB|LWB|RWB|WB|CDM|CM|LCM|RCM|CAM|AM|LM|RM|LW|RW|W|CF|ST|LS|RS|DEF|MID|FWD|WINGER|STRIKER|KEEPER)$/i;

  if (line.includes('\t')) {
    const cols = line.split('\t').map(c => c.trim()).filter(Boolean);
    if (cols.length >= 3 && !cols[0].includes(' ') && !cols[1].includes(' ') && !POS_TOKEN_REGEX.test(cols[1])) {
      name = cols[0] + ' ' + cols[1];
      posRaw = cols.slice(2).join(',');
    } else if (cols.length === 2 && !cols[0].includes(' ') && !cols[1].includes(' ') && !POS_TOKEN_REGEX.test(cols[1].split(/[,/|&\s]+/)[0])) {
      name = cols[0] + ' ' + cols[1];
      posRaw = '';
    } else {
      name = cols[0] || '';
      posRaw = cols.slice(1).join(',');
    }
  } else if (/\(([^)]+)\)\s*$/.test(line)) {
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
    while (words.length > 1 && POS_TOKEN_REGEX.test(words[words.length - 1].replace(/[/|&]/g, ''))) {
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

  const rawPosTokens = posRaw
    ? posRaw.split(/[,/|&]+/).map(p => p.trim()).filter(Boolean)
    : [];
  const positions: string[] = [];
  let trainOnly = false;
  rawPosTokens.forEach(tok => {
    const numTok = tok.match(/^#?(\d{1,3})$/);
    if (numTok) {
      if (!jerseyNumber) jerseyNumber = numTok[1];
    } else if (isTrainOnlyPositionToken(tok)) {
      trainOnly = true;
    } else {
      positions.push(tok.toUpperCase());
    }
  });

  if (!name) return null;
  return normalizePlayerAttendanceModel({
    id: 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    name,
    jerseyNumber,
    positions,
    trainOnly,
    present: true,
    attendanceStatus: 'present',
    absenceReason: '',
    attendanceHistory: [],
    updatedAt: Date.now()
  });
}

export function getSlotCanonicalRoleGroup(slotPos: unknown): string {
  const p = String(slotPos || '').toUpperCase().trim();
  if (p === 'GK') return 'GK';
  if (p === 'CB' || p === 'LCB' || p === 'RCB') return 'CB';
  if (p === 'LB' || p === 'RB' || p === 'LWB' || p === 'RWB' || p === 'WB') return 'WB';
  if (p === 'CM' || p === 'LCM' || p === 'RCM' || p === 'CDM') return 'CM';
  if (p === 'AM' || p === 'CAM' || p === 'LM' || p === 'RM' || p === 'LW' || p === 'RW') return 'AM';
  if (p === 'ST' || p === 'LS' || p === 'RS' || p === 'CF') return 'ST';
  return 'CM';
}

export function normalizePlayerPosToken(rawPos: unknown): string {
  const p = String(rawPos || '').toUpperCase().trim();
  if (p === 'GK' || p === 'KEEPER') return 'GK';
  if (p === 'CB' || p === 'LCB' || p === 'RCB' || p === 'DEF') return 'CB';
  if (p === 'WB' || p === 'LWB' || p === 'RWB' || p === 'LB' || p === 'RB') return 'WB';
  if (p === 'CM' || p === 'LCM' || p === 'RCM' || p === 'CDM' || p === 'MID') return 'CM';
  if (p === 'AM' || p === 'CAM' || p === 'LM' || p === 'RM' || p === 'LW' || p === 'RW' || p === 'W' || p === 'WINGER') return 'AM';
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
    LWB: ['LB', 'LW', 'LM'],
    RB: ['RWB'],
    RWB: ['RB', 'RW', 'RM'],
    LM: ['LW', 'LWB'],
    LW: ['LM'],
    RM: ['RW', 'RWB'],
    RW: ['RM'],
    ST: ['CF'],
    CF: ['ST'],
    CAM: ['AM'],
    AM: ['CAM']
  };
  return Array.isArray(CHANNEL_ALIASES[sTag]) && CHANNEL_ALIASES[sTag].includes(pTag);
}

export function assignPlayersToSlotsByPosition(
  slots: FormationSlot[],
  candidatePlayers: Array<{ name: string; positions?: string[] }>
): void {
  if (!Array.isArray(slots) || slots.length === 0) return;
  slots.forEach(s => { s.playerName = ''; });
  const pool = Array.isArray(candidatePlayers) ? candidatePlayers.filter(p => p && p.name) : [];
  if (pool.length === 0) return;

  const usedNames = new Set<string>();

  // Pass 1: Exact Side/Channel Match on Primary Position
  slots.forEach(slot => {
    if (slot.playerName) return;
    const match = pool.find(p => {
      if (usedNames.has(p.name)) return false;
      const primaryTag = Array.isArray(p.positions) && p.positions.length > 0 ? p.positions[0] : '';
      return doesPosMatchExactChannel(primaryTag, slot.pos);
    });
    if (match) {
      slot.playerName = match.name;
      usedNames.add(match.name);
    }
  });

  // Pass 2: Exact Side/Channel Match on Secondary Position(s)
  slots.forEach(slot => {
    if (slot.playerName) return;
    const match = pool.find(p => {
      if (usedNames.has(p.name)) return false;
      return (Array.isArray(p.positions) ? p.positions : []).some(tag => doesPosMatchExactChannel(tag, slot.pos));
    });
    if (match) {
      slot.playerName = match.name;
      usedNames.add(match.name);
    }
  });

  // Pass 3: Canonical Role-Group Match on Primary Position
  slots.forEach(slot => {
    if (slot.playerName) return;
    const slotGroup = getSlotCanonicalRoleGroup(slot.pos);
    const match = pool.find(p => {
      if (usedNames.has(p.name)) return false;
      const primary = Array.isArray(p.positions) && p.positions.length > 0
        ? normalizePlayerPosToken(p.positions[0])
        : '';
      return primary === slotGroup;
    });
    if (match) {
      slot.playerName = match.name;
      usedNames.add(match.name);
    }
  });

  // Pass 4: Canonical Role-Group Match on Secondary Position(s)
  slots.forEach(slot => {
    if (slot.playerName) return;
    const slotGroup = getSlotCanonicalRoleGroup(slot.pos);
    const match = pool.find(p => {
      if (usedNames.has(p.name)) return false;
      const allGroups = (Array.isArray(p.positions) ? p.positions : [])
        .map(normalizePlayerPosToken)
        .filter(Boolean);
      return allGroups.includes(slotGroup);
    });
    if (match) {
      slot.playerName = match.name;
      usedNames.add(match.name);
    }
  });

  // Pass 5: Adjacent Role Compatibility
  const ADJACENT_ROLES: Record<string, string[]> = {
    GK: [],
    CB: ['WB', 'CM'],
    WB: ['CB', 'AM', 'CM'],
    CM: ['AM', 'CB', 'WB'],
    AM: ['ST', 'CM', 'WB'],
    ST: ['AM', 'CM']
  };
  slots.forEach(slot => {
    if (slot.playerName) return;
    const slotGroup = getSlotCanonicalRoleGroup(slot.pos);
    const compat = ADJACENT_ROLES[slotGroup] || [];
    if (compat.length === 0) return;
    const match = pool.find(p => {
      if (usedNames.has(p.name)) return false;
      const allGroups = (Array.isArray(p.positions) ? p.positions : [])
        .map(normalizePlayerPosToken)
        .filter(Boolean);
      return allGroups.some(g => compat.includes(g));
    });
    if (match) {
      slot.playerName = match.name;
      usedNames.add(match.name);
    }
  });

  // Pass 6: Any Open Slot Fallback
  slots.forEach(slot => {
    if (slot.playerName) return;
    const match = pool.find(p => !usedNames.has(p.name));
    if (match) {
      slot.playerName = match.name;
      usedNames.add(match.name);
    }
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
