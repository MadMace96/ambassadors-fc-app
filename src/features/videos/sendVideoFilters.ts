import type { PlayerRecord, TeamFilmLinkRecord } from '../../shared/contracts.ts';
import { isTrainOnlyPositionToken } from '../../shared/utils/evaluation.ts';
import { getTeamDocSlug, normalizeTombstoneMap } from '../../core/snapshotMerge.ts';
import { fastClone } from '../../core/perf.ts';
import {
  doesPlayerMatchVideoCategory,
  getEligibleVideoCategoriesForPositions,
  getVideoIdentityKey
} from './positionVideoFilter.ts';

export type SendVideoSortKey =
  | 'name_asc'
  | 'name_desc'
  | 'jersey_asc'
  | 'position_asc'
  | 'team_asc'
  | 'match_first';

export interface SendVideoPlayerEntry {
  key: string;
  teamName: string;
  player: PlayerRecord;
  cleanPositions: string[];
  positionGroups: string[];
  isMatched: boolean;
  wasSent: boolean;
  jerseyNumeric: number | null;
}

export interface SendVideoFilterState {
  searchQuery: string;
  teamFilter: string;
  positionFilter: string;
  sortBy: SendVideoSortKey;
}

const ORDERED_POSITION_GROUPS = [
  'Goalkeeping',
  'Center Backs',
  'Full Backs',
  'Center Mids',
  'Attacking Mids',
  'Strikers'
];

function parseJerseyNumber(raw: unknown): number | null {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : null;
}

export function readTeamSnapshotForModal(
  teamName: string,
  cloudSnapshots?: Record<string, any>
): Record<string, any> | null {
  try {
    const raw = JSON.parse(localStorage.getItem('afc_team_state_' + teamName) || 'null');
    if (raw && typeof raw === 'object') return raw;
  } catch {
    // ignore storage errors
  }
  const cloud = cloudSnapshots && cloudSnapshots[teamName];
  return cloud && typeof cloud === 'object' ? cloud : null;
}

export function buildSendVideoPlayerPool(params: {
  activeTeamName: string;
  userTeams?: string[];
  rosterPlayers: PlayerRecord[];
  teamFilmLinks: TeamFilmLinkRecord[];
  cloudSnapshots?: Record<string, any>;
  videoCategory: string;
  vidKey: string;
  libraryVideoId: string;
}): { pool: SendVideoPlayerEntry[]; teamsWithPlayers: string[] } {
  const activeTeam = String(params.activeTeamName || '').trim() || 'Active Team';
  const orderedTeams = Array.from(
    new Set(
      [activeTeam, ...(Array.isArray(params.userTeams) ? params.userTeams : [])]
        .map(t => String(t || '').trim())
        .filter(Boolean)
    )
  );

  const pool: SendVideoPlayerEntry[] = [];
  const teamsWithPlayers: string[] = [];
  const isCulture = params.videoCategory.toLowerCase() === 'culture';

  orderedTeams.forEach(teamName => {
    const isActive = teamName === activeTeam;
    const snap = isActive ? null : readTeamSnapshotForModal(teamName, params.cloudSnapshots);
    const rawRoster: PlayerRecord[] = isActive
      ? (Array.isArray(params.rosterPlayers) ? params.rosterPlayers : [])
      : (snap && Array.isArray(snap.roster) ? snap.roster : []);
    const rawLinks: TeamFilmLinkRecord[] = isActive
      ? (Array.isArray(params.teamFilmLinks) ? params.teamFilmLinks : [])
      : (snap && Array.isArray(snap.teamFilmLinks) ? snap.teamFilmLinks : []);

    const validRoster = rawRoster.filter(p => p && String(p.name || '').trim());
    if (validRoster.length === 0) return;
    teamsWithPlayers.push(teamName);

    const alreadySentSet = new Set<string>();
    rawLinks.forEach(link => {
      if (!link || !link.playerName) return;
      if (
        getVideoIdentityKey(link.url) === params.vidKey ||
        (params.libraryVideoId && link.libraryVideoId === params.libraryVideoId)
      ) {
        alreadySentSet.add(String(link.playerName || '').trim().toLowerCase());
      }
    });

    const seenKeys = new Set<string>();
    validRoster.forEach((player, idx) => {
      const pName = String(player.name || '').trim();
      const idPart = String(player.id || pName.toLowerCase() + '_' + idx);
      const key = teamName + '::' + idPart;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);

      const cleanPositions = (Array.isArray(player.positions) ? player.positions : [])
        .map(pos => String(pos || '').trim().toUpperCase())
        .filter(pos => pos && !isTrainOnlyPositionToken(pos));
      const eligibleGroups = Array.from(getEligibleVideoCategoriesForPositions(cleanPositions)).filter(
        g => g !== 'Culture'
      );
      const isMatched = !isCulture && doesPlayerMatchVideoCategory(cleanPositions, params.videoCategory);

      pool.push({
        key,
        teamName,
        player,
        cleanPositions: Array.from(new Set(cleanPositions)),
        positionGroups: eligibleGroups,
        isMatched,
        wasSent: alreadySentSet.has(pName.toLowerCase()),
        jerseyNumeric: parseJerseyNumber(player.jerseyNumber)
      });
    });
  });

  return { pool, teamsWithPlayers };
}

export function collectPositionFilterOptions(pool: SendVideoPlayerEntry[]): {
  groups: string[];
  tags: string[];
} {
  const groupSet = new Set<string>();
  const tagSet = new Set<string>();
  pool.forEach(entry => {
    entry.positionGroups.forEach(g => groupSet.add(g));
    entry.cleanPositions.forEach(t => tagSet.add(t));
  });
  const groups = ORDERED_POSITION_GROUPS.filter(g => groupSet.has(g));
  const tags = Array.from(tagSet).sort((a, b) => a.localeCompare(b));
  return { groups, tags };
}

export function filterAndSortSendVideoPlayers(
  pool: SendVideoPlayerEntry[],
  filters: SendVideoFilterState
): SendVideoPlayerEntry[] {
  const query = filters.searchQuery.trim().toLowerCase();
  const queryNoHash = query.startsWith('#') ? query.slice(1).trim() : query;

  const filtered = pool.filter(entry => {
    if (filters.teamFilter !== 'ALL' && entry.teamName !== filters.teamFilter) return false;

    if (filters.positionFilter === '__MATCH__') {
      if (!entry.isMatched) return false;
    } else if (filters.positionFilter.startsWith('group:')) {
      const targetGroup = filters.positionFilter.slice(6);
      if (!entry.positionGroups.includes(targetGroup)) return false;
    } else if (filters.positionFilter.startsWith('tag:')) {
      const targetTag = filters.positionFilter.slice(4);
      if (!entry.cleanPositions.includes(targetTag)) return false;
    }

    if (query) {
      const pName = String(entry.player.name || '').toLowerCase();
      const jersey = String(entry.player.jerseyNumber || '').toLowerCase();
      const posBlob = entry.cleanPositions.join(' ').toLowerCase();
      const teamLower = entry.teamName.toLowerCase();
      const matchesText =
        pName.includes(query) ||
        teamLower.includes(query) ||
        posBlob.includes(query) ||
        (queryNoHash && jersey.includes(queryNoHash));
      if (!matchesText) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    const nameCmp = String(a.player.name || '').localeCompare(String(b.player.name || ''));
    switch (filters.sortBy) {
      case 'name_desc':
        return -nameCmp;
      case 'jersey_asc': {
        if (a.jerseyNumeric === null && b.jerseyNumeric === null) return nameCmp;
        if (a.jerseyNumeric === null) return 1;
        if (b.jerseyNumeric === null) return -1;
        return a.jerseyNumeric - b.jerseyNumeric || nameCmp;
      }
      case 'position_asc': {
        const pA = a.cleanPositions[0] || 'ZZZ';
        const pB = b.cleanPositions[0] || 'ZZZ';
        return pA.localeCompare(pB) || nameCmp;
      }
      case 'team_asc':
        return a.teamName.localeCompare(b.teamName) || nameCmp;
      case 'match_first': {
        if (a.isMatched !== b.isMatched) return a.isMatched ? -1 : 1;
        return nameCmp;
      }
      case 'name_asc':
      default:
        return nameCmp;
    }
  });

  return sorted;
}

export function upsertTeamFilmLinksInSnapshot(params: {
  teamName: string;
  entries: Array<{
    playerName: string;
    savedId: string;
    vidTitle: string;
    safeUrl: string;
    vidKey: string;
    libId: string;
    videoCategory: string;
    coachingNote: string;
    defaultNote: string;
    todayIso: string;
    createdByName: string;
    createdByEmail: string;
    stamp: number;
  }>;
  cloudSnapshots?: Record<string, any>;
  saveTeamSnapshotLocally?: (teamName: string, snapshot: Record<string, any>) => void;
  writeMergedTeamSnapshotToCloud?: (teamName: string, snapshot: Record<string, any>) => Promise<void> | void;
}): void {
  const existingRaw = readTeamSnapshotForModal(params.teamName, params.cloudSnapshots);
  const now = Date.now();
  const nextSnap: Record<string, any> = existingRaw
    ? fastClone(existingRaw)
    : {
        teamName: params.teamName,
        teamSlug: getTeamDocSlug(params.teamName),
        sessions: [],
        games: [],
        roster: [],
        gameRoster: [],
        teamFilmLinks: [],
        deletedSessionIds: {},
        deletedGameIds: {},
        deletedPlayerIds: {},
        deletedTeamFilmIds: {},
        updatedAt: now
      };
  const links: TeamFilmLinkRecord[] = Array.isArray(nextSnap.teamFilmLinks) ? nextSnap.teamFilmLinks : [];
  const deletedFilms = normalizeTombstoneMap(nextSnap.deletedTeamFilmIds);

  params.entries.forEach(item => {
    delete deletedFilms[item.savedId];
    const existing = links.find(
      l =>
        l &&
        String(l.playerName || '').trim().toLowerCase() === item.playerName.toLowerCase() &&
        (getVideoIdentityKey(l.url) === item.vidKey || (item.libId && l.libraryVideoId === item.libId))
    );
    if (existing) {
      existing.teamName = params.teamName;
      existing.title = item.vidTitle;
      existing.url = item.safeUrl;
      existing.notes = item.coachingNote || existing.notes || item.defaultNote;
      existing.eventDate = item.todayIso;
      existing.sourceCategory = item.videoCategory || existing.sourceCategory;
      existing.libraryVideoId = item.libId || existing.libraryVideoId;
      existing.updatedAt = item.stamp;
    } else {
      links.unshift({
        id: item.savedId,
        teamName: params.teamName,
        title: item.vidTitle,
        url: item.safeUrl,
        playerName: item.playerName,
        category: 'Personal Review',
        libraryVideoId: item.libId || undefined,
        sourceCategory: item.videoCategory || undefined,
        eventDate: item.todayIso,
        notes: item.coachingNote || item.defaultNote,
        createdByName: item.createdByName,
        createdByEmail: item.createdByEmail,
        createdAt: item.stamp,
        updatedAt: item.stamp
      });
    }
  });

  nextSnap.teamName = params.teamName;
  nextSnap.teamSlug = getTeamDocSlug(params.teamName);
  nextSnap.teamFilmLinks = links;
  nextSnap.deletedTeamFilmIds = deletedFilms;
  nextSnap.updatedAt = now;

  params.saveTeamSnapshotLocally?.(params.teamName, nextSnap);
  if (params.cloudSnapshots) {
    params.cloudSnapshots[params.teamName] = fastClone(nextSnap);
  }
  if (params.writeMergedTeamSnapshotToCloud) {
    void params.writeMergedTeamSnapshotToCloud(params.teamName, nextSnap);
  }
}
