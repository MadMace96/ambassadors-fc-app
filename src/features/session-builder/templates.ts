import type { PlayerRecord } from '../../shared/contracts.ts';
import { buildDefaultScrimmageSlots } from './scrimmageHelpers.ts';

export function getSessionPartTypeDisplayLabel(rawType: unknown): string {
  const key = String(rawType || '').trim().toLowerCase();
  const map: Record<string, string> = {
    teamtalk: 'Team Talk',
    warmup: 'Warm-Up',
    technical: 'Technical',
    tactical: 'Tactical',
    scrimmage: 'Scrimmage',
    devotional: 'Devotional',
    fitness: 'Fitness'
  };
  return map[key] || (rawType ? String(rawType) : 'Activity');
}

export function isTeamTalkPart(part: Record<string, any> | null | undefined): boolean {
  if (!part) return false;
  const t = String(part.type || '').trim().toLowerCase();
  return t === 'teamtalk' || /^team[\s_-]?talk$/i.test(t);
}

export function createTeamTalkStandardPart(initialCoachingPoints = ''): Record<string, any> {
  return {
    id: 'part_' + Date.now() + '_tt',
    type: 'teamtalk',
    title: 'Session Focus & Team Talk',
    duration: 10,
    gifUrl: '',
    referenceLinks: '',
    teamTalkVideos: [],
    coachingPoints: String(initialCoachingPoints || ''),
    notes: '',
    scrimmageGuests: [],
    scrimmageNavy: [],
    scrimmageWhite: [],
    scrimmageNavyFormation: '4-2-2',
    scrimmageWhiteFormation: '4-2-2',
    scrimmageNavySlots: [],
    scrimmageWhiteSlots: []
  };
}

export function ensureStandardTeamTalkPart(
  partsList: Array<Record<string, any>>,
  fallbackSessionCoachingPoints = ''
): Array<Record<string, any>> {
  const list = Array.isArray(partsList) ? partsList.slice() : [];
  let ttPart = list.find(isTeamTalkPart);
  if (!ttPart) {
    ttPart = createTeamTalkStandardPart(fallbackSessionCoachingPoints);
    list.unshift(ttPart);
  } else if (!String(ttPart.coachingPoints || '').trim() && String(fallbackSessionCoachingPoints || '').trim()) {
    ttPart.coachingPoints = String(fallbackSessionCoachingPoints || '').trim();
  }
  if (!Array.isArray(ttPart.teamTalkVideos)) ttPart.teamTalkVideos = [];

  const seenVidKeys = new Set(
    ttPart.teamTalkVideos
      .map((v: Record<string, any>) => String((v && (v.url || v.title)) || '').trim().toLowerCase())
      .filter(Boolean)
  );
  list.forEach(part => {
    if (!part) return;
    if (Array.isArray(part.teamTalkVideos) && part !== ttPart) {
      part.teamTalkVideos.forEach((v: Record<string, any>) => {
        const key = String((v && (v.url || v.title)) || '').trim().toLowerCase();
        if (!key || !seenVidKeys.has(key)) {
          if (key) seenVidKeys.add(key);
          ttPart!.teamTalkVideos.push(v);
        }
      });
      part.teamTalkVideos = [];
    }
    if (Array.isArray(part.warmupVideos) && part.warmupVideos.length > 0) {
      part.warmupVideos.forEach((v: Record<string, any>) => {
        const key = String((v && (v.url || v.title)) || '').trim().toLowerCase();
        if (!key || !seenVidKeys.has(key)) {
          if (key) seenVidKeys.add(key);
          ttPart!.teamTalkVideos.push(v);
        }
      });
      part.warmupVideos = [];
    }
    const tLower = String(part.type || '').trim().toLowerCase();
    if (part !== ttPart && tLower === 'warmup' && String(part.referenceLinks || '').trim()) {
      if (!String(ttPart!.referenceLinks || '').trim()) {
        ttPart!.referenceLinks = part.referenceLinks;
      }
      part.referenceLinks = '';
    }
  });

  return list;
}

export function buildStandard5PartTemplate(rosterPlayers: PlayerRecord[] = []): Array<Record<string, any>> {
  const ts = Date.now();
  const createBasePart = (
    idxOffset: number,
    type: string,
    title: string,
    duration: number,
    coachingPoints: string,
    notes: string
  ) => {
    const partObj: Record<string, any> = {
      id: 'part_' + ts + '_' + idxOffset,
      type,
      title,
      duration,
      gifUrl: '',
      referenceLinks: '',
      teamTalkVideos: [],
      coachingPoints: coachingPoints || '',
      notes: notes || '',
      scrimmageGuests: [],
      scrimmageNavy: [],
      scrimmageWhite: [],
      scrimmageNavyFormation: '4-2-2',
      scrimmageWhiteFormation: '4-2-2',
      scrimmageNavySlots: [],
      scrimmageWhiteSlots: []
    };
    partObj.scrimmageNavySlots = buildDefaultScrimmageSlots('4-2-2', 'navy', [], partObj, rosterPlayers);
    partObj.scrimmageWhiteSlots = buildDefaultScrimmageSlots('4-2-2', 'white', [], partObj, rosterPlayers);
    return partObj;
  };
  return [
    createTeamTalkStandardPart(),
    createBasePart(
      1,
      'warmup',
      'Warm-Up Activity',
      15,
      '• Dynamic movement & progressive ball mastery\n• High-tempo touches and quick awareness',
      'Dynamic mobility, activation patterns, and progressive ball touches before technical work.'
    ),
    createBasePart(
      2,
      'technical',
      'Technical Practice 1',
      20,
      '• Quality first touch away from pressure\n• Firm, accurate passing & open body shape',
      'Use Pick Drill to attach a Technical drill from the library.'
    ),
    createBasePart(
      3,
      'technical',
      'Technical Practice 2',
      20,
      '• Add directional pressure or decision-making progression\n• Check shoulders before receiving & accelerate into space',
      'Second technical block or progression from Technical Practice 1.'
    ),
    createBasePart(
      4,
      'scrimmage',
      'Small-Sided Scrimmage',
      25,
      '• Apply session technical focus inside live match play\n• Quick transition reactions on gain or loss of possession',
      'Organize Navy vs White squads on the tactical fields below.'
    ),
    createBasePart(
      5,
      'devotional',
      'Team Devotional',
      10,
      '• Gather squad in a focused end-of-session huddle\n• Connect character & faith theme to effort and teamwork',
      'Share scripture or character reflection, prayer, and session takeaways.'
    )
  ];
}

export interface WarmupPresetTemplate {
  id: string;
  label: string;
  title: string;
  duration: number;
  coachingPoints: string;
  notes: string;
  isCustom?: boolean;
}

const CUSTOM_WARMUP_TEMPLATES_STORAGE_KEY = 'afc_custom_warmup_templates';
const HIDDEN_BUILTIN_WARMUPS_STORAGE_KEY = 'afc_hidden_builtin_warmups';

export const WARMUP_PRESET_TEMPLATES: WarmupPresetTemplate[] = [
  {
    id: 'warmup_dynamic_ball_mastery',
    label: 'Dynamic Mobility & Ball Mastery (15m)',
    title: 'Dynamic Mobility & Ball Mastery',
    duration: 15,
    coachingPoints:
      '• Quality ankles/knees/hips activation before top speed\n• Keep head up between ball mastery touches\n• Progressive tempo from light rhythm to sharp cuts',
    notes: '• 5 min FIFA 11+ mobility sequence\n• 5 min 2-cone toe taps, sole rolls & inside-outside weaves\n• 5 min acceleration bursts & decel checks'
  },
  {
    id: 'warmup_rondo_activation',
    label: 'Rondo & Passing Activation (15m)',
    title: 'Rondo & Passing Activation',
    duration: 15,
    coachingPoints:
      '• Open hips before ball arrives\n• Quick reactions on turnover to win ball in 5 seconds\n• Crisp 1-2 touch tempo with vocal support',
    notes: '• 4v1 or 5v2 grids (10x10 yds)\n• Dynamic stretches between 90-second reps\n• Progress to 1-touch or split-pass bonus points'
  },
  {
    id: 'warmup_saq_speed_agility',
    label: 'SAQ Speed & Agility Primer (12m)',
    title: 'SAQ Speed & Agility Primer',
    duration: 12,
    coachingPoints:
      '• Drive knees and arms cleanly through first 3 steps\n• Drop hips on change of direction\n• Explosive reaction to visual coach cue',
    notes: '• Ladder quick-feet + low hurdle hops\n• Mirror tag 1v1 over 8 yards\n• Finish with 2 x 15-yard reactive sprints'
  },
  {
    id: 'warmup_technical_passing_primer',
    label: 'Technical Y-Passing Primer (15m)',
    title: 'Technical Y-Passing Primer',
    duration: 15,
    coachingPoints:
      '• Check off cone right before pass is struck\n• Receive across back foot to play forward\n• Follow pass at match jog into next station',
    notes: '• Y-shape passing diamond (12-15 yd legs)\n• Up-back-through pattern with dynamic lunge/skip return\n• Switch rotation direction at halfway mark'
  }
];

export function loadHiddenBuiltinWarmupIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_BUILTIN_WARMUPS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(x => String(x || '')).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function loadCustomWarmupTemplates(): WarmupPresetTemplate[] {
  try {
    const raw = localStorage.getItem(CUSTOM_WARMUP_TEMPLATES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => ({
        id: String(item.id || 'custom_warmup_' + idx),
        label: String(item.label || item.title || 'Custom Warm-Up'),
        title: String(item.title || item.label || 'Warm-Up Activity'),
        duration: Math.max(1, Number(item.duration || 15)),
        coachingPoints: String(item.coachingPoints || ''),
        notes: String(item.notes || ''),
        isCustom: true
      }));
  } catch {
    return [];
  }
}

export function saveCustomWarmupTemplate(tpl: {
  label: string;
  title: string;
  duration: number;
  coachingPoints: string;
  notes: string;
}): WarmupPresetTemplate[] {
  const existing = loadCustomWarmupTemplates();
  const cleanLabel = String(tpl.label || tpl.title || '').trim();
  if (!cleanLabel) return existing;
  const entry: WarmupPresetTemplate = {
    id: 'custom_warmup_' + Date.now(),
    label: cleanLabel,
    title: String(tpl.title || cleanLabel).trim(),
    duration: Math.max(1, Number(tpl.duration || 15)),
    coachingPoints: String(tpl.coachingPoints || ''),
    notes: String(tpl.notes || ''),
    isCustom: true
  };
  const deduped = existing.filter(e => e.label.toLowerCase() !== cleanLabel.toLowerCase());
  const next = [entry, ...deduped].slice(0, 20);
  try {
    localStorage.setItem(CUSTOM_WARMUP_TEMPLATES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function deleteWarmupPresetTemplate(presetId: string): { removedCustom: boolean; hiddenBuiltin: boolean } {
  const cleanId = String(presetId || '').trim();
  if (!cleanId) return { removedCustom: false, hiddenBuiltin: false };
  const customList = loadCustomWarmupTemplates();
  const nextCustom = customList.filter(t => t.id !== cleanId);
  if (nextCustom.length !== customList.length) {
    try {
      localStorage.setItem(CUSTOM_WARMUP_TEMPLATES_STORAGE_KEY, JSON.stringify(nextCustom));
    } catch {
      // ignore storage errors
    }
    return { removedCustom: true, hiddenBuiltin: false };
  }
  const isBuiltin = WARMUP_PRESET_TEMPLATES.some(t => t.id === cleanId);
  if (isBuiltin) {
    const hidden = new Set(loadHiddenBuiltinWarmupIds());
    hidden.add(cleanId);
    try {
      localStorage.setItem(HIDDEN_BUILTIN_WARMUPS_STORAGE_KEY, JSON.stringify(Array.from(hidden)));
    } catch {
      // ignore storage errors
    }
    return { removedCustom: false, hiddenBuiltin: true };
  }
  return { removedCustom: false, hiddenBuiltin: false };
}

export function restoreHiddenBuiltinWarmups(): void {
  try {
    localStorage.removeItem(HIDDEN_BUILTIN_WARMUPS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getAllWarmupTemplates(): WarmupPresetTemplate[] {
  const hiddenSet = new Set(loadHiddenBuiltinWarmupIds());
  const builtins = WARMUP_PRESET_TEMPLATES.filter(t => !hiddenSet.has(t.id));
  return [...loadCustomWarmupTemplates(), ...builtins];
}

