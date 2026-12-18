import type { PlayerRecord, TeamFilmLinkRecord } from '../../shared/contracts.ts';
import { isTrainOnlyPositionToken } from '../../shared/utils/evaluation.ts';
import { extractYouTubeMeta, isEmbeddableVideoSource, sanitizeExternalHttpUrl } from '../../shared/utils/media.ts';
import { findPreviewedPlayerInRoster } from '../../core/playerPreview.ts';

export type PositionVideoCategory =
  | 'Culture'
  | 'Goalkeeping'
  | 'Center Backs'
  | 'Full Backs'
  | 'Center Mids'
  | 'Attacking Mids'
  | 'Strikers';

const POSITION_CATEGORY_BY_TOKEN: Record<string, PositionVideoCategory> = {
  GK: 'Goalkeeping',
  CB: 'Center Backs',
  LCB: 'Center Backs',
  RCB: 'Center Backs',
  LB: 'Full Backs',
  RB: 'Full Backs',
  LWB: 'Full Backs',
  RWB: 'Full Backs',
  WB: 'Full Backs',
  FB: 'Full Backs',
  CDM: 'Center Mids',
  LDM: 'Center Mids',
  RDM: 'Center Mids',
  CM: 'Center Mids',
  LCM: 'Center Mids',
  RCM: 'Center Mids',
  CAM: 'Attacking Mids',
  LAM: 'Attacking Mids',
  RAM: 'Attacking Mids',
  LW: 'Attacking Mids',
  LM: 'Attacking Mids',
  RW: 'Attacking Mids',
  RM: 'Attacking Mids',
  AM: 'Attacking Mids',
  ST: 'Strikers',
  LS: 'Strikers',
  RS: 'Strikers',
  CF: 'Strikers'
};

const EXPLICIT_POSITION_CATEGORIES: Array<{ category: PositionVideoCategory; re: RegExp }> = [
  { category: 'Goalkeeping', re: /\b(goalkeep\w*|keeper|gk)\b/i },
  { category: 'Center Backs', re: /\b(center[\s-]*back\w*|centre[\s-]*back\w*|cb)\b/i },
  { category: 'Full Backs', re: /\b(full[\s-]*back\w*|wing[\s-]*back\w*|fb|wb|lb|rb)\b/i },
  { category: 'Center Mids', re: /\b(center[\s-]*mid\w*|centre[\s-]*mid\w*|holding[\s-]*mid\w*|cdm|cm)\b/i },
  { category: 'Attacking Mids', re: /\b(attacking[\s-]*mid\w*|cam|winger\w*|am)\b/i },
  { category: 'Strikers', re: /\b(striker\w*|forward\w*|center[\s-]*forward|st|cf)\b/i }
];

const CATEGORY_KEYWORD_PATTERNS: Array<{ category: PositionVideoCategory; re: RegExp }> = [
  { category: 'Goalkeeping', re: /\b(gk|goalkeep\w*|keeper|shot[\s-]*stopp\w*|set\s*position)\b/i },
  { category: 'Center Backs', re: /\b(cb|lcb|rcb|center[\s-]*back\w*|centre[\s-]*back\w*|back\s*line)\b/i },
  { category: 'Full Backs', re: /\b(lb|rb|lwb|rwb|fb|wb|full[\s-]*back\w*|wing[\s-]*back\w*|overlap\w*)\b/i },
  { category: 'Center Mids', re: /\b(cm|lcm|rcm|cdm|center[\s-]*mid\w*|centre[\s-]*mid\w*|holding\s*mid\w*|pivot|(?:number\s*|no\.?\s*|#)(?:6|8))\b/i },
  { category: 'Attacking Mids', re: /\b(cam|am|lam|ram|lw|lm|rw|rm|attacking[\s-]*mid\w*|winger\w*|half[\s-]*space|playmak\w*|(?:number\s*|no\.?\s*|#)10)\b/i },
  { category: 'Strikers', re: /\b(st|ls|rs|cf|striker\w*|forward\w*|center\s*forward|finish\w*|(?:number\s*|no\.?\s*|#)9)\b/i }
];

export function resolveVideoCanonicalUrl(item: Record<string, any> | null | undefined): string {
  if (!item) return '';
  const raw = String(item.url || item.youtubeUrl || item.videoUrl || item.vimeoUrl || '').trim();
  return sanitizeExternalHttpUrl(raw) || raw;
}

export function getVideoIdentityKey(itemOrUrl: Record<string, any> | string | null | undefined): string {
  const url = typeof itemOrUrl === 'string' ? itemOrUrl.trim() : resolveVideoCanonicalUrl(itemOrUrl);
  if (!url) return '';
  const yt = extractYouTubeMeta(url);
  if (yt?.id) return 'yt:' + yt.id;
  return url.replace(/\/+$/, '').toLowerCase();
}

export function resolveMatchedRosterPlayerForVideos(
  currentUser: Record<string, any> | null | undefined,
  rosterPlayers: PlayerRecord[] | null | undefined,
  userAccessRegistry?: Record<string, any> | null
): { player: (PlayerRecord & Record<string, any>) | null; playerName: string; positions: string[] } {
  const list = Array.isArray(rosterPlayers) ? rosterPlayers : [];
  if (!currentUser || list.length === 0) return { player: null, playerName: '', positions: [] };

  const email = String(currentUser.email || '').trim().toLowerCase();
  const displayName = String(currentUser.displayName || '').trim().toLowerCase();
  const regName = email && userAccessRegistry && userAccessRegistry[email]
    ? String(userAccessRegistry[email].name || '').trim().toLowerCase()
    : '';

  const previewMatch = findPreviewedPlayerInRoster(list);
  let matched: (PlayerRecord & Record<string, any>) | null = previewMatch.player;
  if (!matched && email) {
    matched = (list.find(p => p && String(p.email || '').trim().toLowerCase() === email) as any) || null;
  }
  const candidates = Array.from(new Set([regName, displayName].filter(Boolean)));
  if (!matched) {
    for (const c of candidates) {
      matched =
        (list.find(p => p && String(p.name || '').replace(/\s+/g, ' ').trim().toLowerCase() === c) as any) || null;
      if (matched) break;
    }
  }
  if (!matched) {
    for (const c of candidates) {
      if (c.length < 3) continue;
      const partials = list.filter(p => {
        const pn = String((p && p.name) || '').replace(/\s+/g, ' ').trim().toLowerCase();
        return Boolean(pn && (pn.includes(c) || c.includes(pn)));
      });
      if (partials.length === 1) {
        matched = partials[0] as any;
        break;
      }
    }
  }
  if (!matched) {
    const fallbackName = String((email && userAccessRegistry?.[email]?.name) || currentUser.displayName || '').trim();
    return { player: null, playerName: fallbackName, positions: [] };
  }
  const cleanPos = Array.isArray(matched.positions)
    ? matched.positions.map(p => String(p || '').trim().toUpperCase()).filter(p => p && !isTrainOnlyPositionToken(p))
    : [];
  return {
    player: matched,
    playerName: String(matched.name || '').trim(),
    positions: Array.from(new Set(cleanPos))
  };
}

export function getEligibleVideoCategoriesForPositions(positions: string[]): Set<string> {
  const cats = new Set<string>();
  (Array.isArray(positions) ? positions : []).forEach(raw => {
    const token = String(raw || '').trim().toUpperCase();
    if (!token || isTrainOnlyPositionToken(token)) return;
    const mapped = POSITION_CATEGORY_BY_TOKEN[token];
    if (mapped) cats.add(mapped);
  });
  return cats;
}

export function doesPlayerMatchVideoCategory(positions: string[], videoCategory: string): boolean {
  const cat = String(videoCategory || '').trim().toLowerCase();
  if (!cat || cat === 'culture') return false;
  const eligible = getEligibleVideoCategoriesForPositions(positions);
  const normalizedCat = /wing[\s-]*back/i.test(cat) ? 'full backs' : cat;
  for (const c of eligible) {
    const lower = c.toLowerCase();
    if (normalizedCat === lower || normalizedCat.includes(lower) || lower.includes(normalizedCat)) return true;
  }
  return false;
}

export function filterTeamLinksForPlayer(
  links: TeamFilmLinkRecord[] | null | undefined,
  playerName: string
): TeamFilmLinkRecord[] {
  const target = String(playerName || '').trim().toLowerCase();
  return (Array.isArray(links) ? links : []).filter(link => {
    if (!link) return false;
    const assigned = String(link.playerName || '').trim().toLowerCase();
    if (!assigned) return true;
    return Boolean(target && assigned === target);
  });
}

export interface CoachSentVideoMeta {
  linkId: string;
  notes: string;
  eventDate: string;
  sentBy: string;
}

export function buildCoachSentVideosForPlayer(
  teamFilmLinks: TeamFilmLinkRecord[] | null | undefined,
  playerName: string,
  activeTeamName?: string
): {
  byKey: Map<string, CoachSentVideoMeta>;
  byId: Map<string, CoachSentVideoMeta>;
  links: TeamFilmLinkRecord[];
} {
  const byKey = new Map<string, CoachSentVideoMeta>();
  const byId = new Map<string, CoachSentVideoMeta>();
  const target = String(playerName || '').trim().toLowerCase();
  const teamNorm = String(activeTeamName || '').trim().toLowerCase();
  const matchedLinks: TeamFilmLinkRecord[] = [];
  if (!target || !Array.isArray(teamFilmLinks)) return { byKey, byId, links: matchedLinks };

  teamFilmLinks.forEach(link => {
    if (!link) return;
    const linkTeamNorm = String(link.teamName || '').trim().toLowerCase();
    if (teamNorm && linkTeamNorm && linkTeamNorm !== teamNorm) return;
    const lp = String(link.playerName || '').trim().toLowerCase();
    if (!lp || lp !== target) return;
    matchedLinks.push(link);
    const meta: CoachSentVideoMeta = {
      linkId: link.id,
      notes: String(link.notes || '').trim(),
      eventDate: String(link.eventDate || '').trim(),
      sentBy: String(link.createdByName || 'Coach').trim()
    };
    const key = getVideoIdentityKey(link.url);
    if (key && !byKey.has(key)) byKey.set(key, meta);
    const libId = String(link.libraryVideoId || '').trim();
    if (libId && !byId.has(libId)) byId.set(libId, meta);
  });

  return { byKey, byId, links: matchedLinks };
}

function doesVideoMatchEligibleCategories(item: Record<string, any>, eligible: Set<string>): boolean {
  if (eligible.size === 0) return false;
  const cat = String(item.category || '').trim().toLowerCase();
  if (cat === 'culture') return false;
  const normalizedCat = /wing[\s-]*back/i.test(cat) ? 'full backs' : cat;
  const explicitMatch = EXPLICIT_POSITION_CATEGORIES.find(
    entry => normalizedCat === entry.category.toLowerCase() || entry.re.test(normalizedCat)
  );
  if (explicitMatch) {
    return eligible.has(explicitMatch.category);
  }
  const blob = [item.category, item.subCategory, item.title, ...(Array.isArray(item.tags) ? item.tags : [])]
    .join(' ')
    .toLowerCase();
  return CATEGORY_KEYWORD_PATTERNS.some(entry => eligible.has(entry.category) && entry.re.test(blob));
}

export function getPositionScopedVideosForPlayer(opts: {
  videoLibrary: Array<Record<string, any>>;
  drillLibrary?: Array<Record<string, any>>;
  teamFilmLinks?: TeamFilmLinkRecord[];
  activeTeamName?: string;
  playerPositions: string[];
  playerName: string;
}): Array<Record<string, any>> {
  const eligible = getEligibleVideoCategoriesForPositions(opts.playerPositions);
  const sentIndex = buildCoachSentVideosForPlayer(opts.teamFilmLinks, opts.playerName, opts.activeTeamName);
  const seen = new Set<string>();
  const combined: Array<Record<string, any>> = [];

  const pushCandidate = (entry: Record<string, any>, resolvedUrl: string) => {
    const safeUrl = sanitizeExternalHttpUrl(resolvedUrl);
    if (!safeUrl) return;
    if (!isEmbeddableVideoSource(safeUrl) && !extractYouTubeMeta(safeUrl)) return;
    const key = getVideoIdentityKey(safeUrl);
    if (!key || seen.has(key)) return;
    seen.add(key);

    const entryId = String(entry.id || '').trim();
    const sentMeta = sentIndex.byKey.get(key) || (entryId ? sentIndex.byId.get(entryId) : undefined);
    const matchesPosition = doesVideoMatchEligibleCategories(entry, eligible);
    if (!sentMeta && !matchesPosition) return;

    combined.push({
      ...entry,
      url: safeUrl,
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      _coachSentMeta: sentMeta || null
    });
  };

  (Array.isArray(opts.videoLibrary) ? opts.videoLibrary : []).forEach(v => {
    if (!v || v.deleted) return;
    pushCandidate(v, resolveVideoCanonicalUrl(v));
  });

  (Array.isArray(opts.drillLibrary) ? opts.drillLibrary : []).forEach(d => {
    if (!d || d.deleted) return;
    const url = resolveVideoCanonicalUrl(d);
    if (!extractYouTubeMeta(url)) return;
    pushCandidate({ ...d, category: d.category || 'Tactical & Technical', subCategory: d.subCategory || '' }, url);
  });

  sentIndex.links.forEach(link => {
    const safeUrl = sanitizeExternalHttpUrl(link.url);
    if (!safeUrl) return;
    const key = getVideoIdentityKey(safeUrl);
    if (!key || seen.has(key)) return;
    seen.add(key);
    combined.push({
      id: link.libraryVideoId || link.id,
      title: link.title || 'Coach Assigned Video',
      url: safeUrl,
      category: link.sourceCategory || link.category || 'Assigned Film',
      tags: [],
      _coachSentMeta: {
        linkId: link.id,
        notes: String(link.notes || '').trim(),
        eventDate: String(link.eventDate || '').trim(),
        sentBy: String(link.createdByName || 'Coach').trim()
      }
    });
  });

  return combined.sort((a, b) => {
    const aSent = a._coachSentMeta ? 1 : 0;
    const bSent = b._coachSentMeta ? 1 : 0;
    return bSent - aSent;
  });
}
