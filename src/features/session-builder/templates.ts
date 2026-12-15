import type { PlayerRecord } from '../../shared/contracts.ts';
import { buildSessionPartsFromStructureTemplate } from './sessionStructureTemplates.ts';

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
    scrimmageNavyFormation: '4-4-2 Flat',
    scrimmageWhiteFormation: '4-4-2 Diamond',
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
  return buildSessionPartsFromStructureTemplate('standard', rosterPlayers);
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

export const WARMUP_PRESET_TEMPLATES: WarmupPresetTemplate[] = [];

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

