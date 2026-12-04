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
