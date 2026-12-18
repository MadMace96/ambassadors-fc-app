import type { PlayerRecord, TeamFilmLinkRecord } from '../../shared/contracts.ts';
import { extractYouTubeMeta } from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import {
  getPositionScopedVideosForPlayer,
  resolveMatchedRosterPlayerForVideos
} from './positionVideoFilter.ts';

const ALLOWED_VIDEO_CATEGORIES = [
  'Culture',
  'Strikers',
  'Attacking Mids',
  'Center Mids',
  'Center Backs',
  'Full Backs',
  'Goalkeeping'
];

export function isTacticalOrTechnicalYouTubeItem(item: Record<string, any> | null | undefined): boolean {
  if (!item || item.deleted) return false;
  const rawUrl = String(item.url || item.youtubeUrl || item.videoUrl || '').trim();
  const yt = extractYouTubeMeta(rawUrl);
  if (!yt) return false;
  const blob = [
    item.category,
    item.subCategory,
    item.title,
    ...(Array.isArray(item.tags) ? item.tags : [])
  ]
    .join(' ')
    .toLowerCase();
  const matchesTacticalTechnical =
    /(tactical|technical|culture|striker|attacking|mid|center|back|goalkeep|possess|pass|first\s*touch|touch|finish|press|shape|positioning|scan|build\s*up|defend|attack|transition|switch|awareness|1v1|rondo|decision|movement|wing|full\s*back|cb|cm|am|st|gk)/i.test(
      blob
    );
  return matchesTacticalTechnical || Boolean(item.url && !item.gifUrl);
}

export function getTacticalTechnicalYouTubeVideos(
  videoLibrary: Array<Record<string, any>>,
  drillLibrary: Array<Record<string, any>> = []
): Array<Record<string, any>> {
  const seen = new Set<string>();
  const combined: Array<Record<string, any>> = [];
  const pushIfUnique = (entry: Record<string, any>, fallbackUrl: string) => {
    const yt = extractYouTubeMeta(fallbackUrl);
    if (!yt) return;
    const dedupeKey = yt.id || fallbackUrl.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    combined.push({
      ...entry,
      url: fallbackUrl,
      tags: Array.isArray(entry.tags) ? entry.tags : []
    });
  };

  (Array.isArray(videoLibrary) ? videoLibrary : []).forEach(v => {
    const url = String((v && (v.url || v.youtubeUrl || v.videoUrl)) || '').trim();
    if (extractYouTubeMeta(url)) {
      pushIfUnique(v, url);
    }
  });

  (Array.isArray(drillLibrary) ? drillLibrary : []).forEach(d => {
    if (!d || d.deleted) return;
    const url = String(d.youtubeUrl || d.videoUrl || d.url || '').trim();
    if (extractYouTubeMeta(url) && isTacticalOrTechnicalYouTubeItem(d)) {
      pushIfUnique(
        {
          ...d,
          category: d.category || 'Tactical & Technical',
          subCategory: d.subCategory || ''
        },
        url
      );
    }
  });

  return combined;
}

export function renderVideoLibraryView(ctx: {
  currentUser?: Record<string, any> | null;
  currentUserRole?: string;
  activeTeamName?: string;
  rosterPlayers?: PlayerRecord[];
  teamFilmLinks?: TeamFilmLinkRecord[];
  userAccessRegistry?: Record<string, any>;
  userLibraryAccess: { drills: boolean; videos: boolean };
  videoLibrary: Array<Record<string, any>>;
  drillLibrary?: Array<Record<string, any>>;
  videoVisibleLimit: number;
  setVideoVisibleLimit: (val: number) => void;
  openVideoItemInModal: (item: Record<string, any>) => void;
  openVideoMetadataModal: (item: Record<string, any>) => void;
  openSendVideoToPlayerModal?: (item: Record<string, any>) => void;
  getVideoWatchCardStatus?: (item: Record<string, any>) => {
    userWatched: boolean;
    userCount: number;
    totalWatches: number;
    uniqueWatchers: number;
  };
}): void {
  const grid = document.getElementById('videoLibraryGrid');
  const searchEl = document.getElementById('videoSearchInput') as HTMLInputElement | null;
  const catSel = document.getElementById('videoCategoryFilter') as HTMLSelectElement | null;
  const subSel = document.getElementById('videoSubCategoryFilter') as HTMLSelectElement | null;
  if (!grid) return;

  if (!ctx.userLibraryAccess.videos) {
    grid.innerHTML = '';
    return;
  }

  const isPlayerView = ctx.currentUserRole === 'Player';
  const canSendToPlayers = Boolean(
    !isPlayerView && ctx.currentUserRole !== 'Team Manager' && typeof ctx.openSendVideoToPlayerModal === 'function'
  );
  const matchedPlayer = isPlayerView
    ? resolveMatchedRosterPlayerForVideos(ctx.currentUser || null, ctx.rosterPlayers || [], ctx.userAccessRegistry)
    : { player: null, playerName: '', positions: [] as string[] };

  const headingEl = document.querySelector('#videoLibraryContentCard h2');
  const subHeadingEl = document.querySelector('#videoLibraryContentCard .card-header p');
  if (headingEl) {
    headingEl.textContent = isPlayerView
      ? matchedPlayer.positions.length > 0
        ? 'Player Film Room • ' + matchedPlayer.positions.join('/')
        : 'Player Film Room'
      : 'Club Library';
  }
  if (subHeadingEl) {
    subHeadingEl.textContent = isPlayerView
      ? matchedPlayer.positions.length > 0
        ? 'Videos matched to your positions (' + matchedPlayer.positions.join(', ') + ') and videos sent by your coach.'
        : 'Only videos sent specifically by your coach are shown until your position(s) are assigned.'
      : 'Club-wide film synced across Google Sheet tabs. Watch, edit categories/#tags, or send clips directly to players.';
  }

  const sourceVideos = isPlayerView
    ? getPositionScopedVideosForPlayer({
        videoLibrary: ctx.videoLibrary,
        drillLibrary: ctx.drillLibrary || [],
        teamFilmLinks: ctx.teamFilmLinks || [],
        activeTeamName: ctx.activeTeamName,
        playerPositions: matchedPlayer.positions,
        playerName: matchedPlayer.playerName
      })
    : ctx.videoLibrary;

  const selectedCat = catSel ? catSel.value : 'ALL';
  const selectedSub = subSel ? subSel.value : 'ALL';
  const query = (searchEl ? searchEl.value : '').trim().toLowerCase();

  const extraCats = Array.from(new Set(sourceVideos.map(v => v.category).filter(Boolean))).filter(
    c => !ALLOWED_VIDEO_CATEGORIES.some(ac => ac.toLowerCase() === String(c).toLowerCase())
  );
  const allCats = [...ALLOWED_VIDEO_CATEGORIES, ...extraCats];

  if (catSel) {
    catSel.innerHTML =
      '<option value="ALL">Categories (' +
      sourceVideos.length +
      ')</option>' +
      allCats
        .map(c => {
          const count = sourceVideos.filter(v => (v.category || '').toLowerCase() === String(c).toLowerCase()).length;
          if (isPlayerView && count === 0) return '';
          return (
            '<option value="' +
            escapeHtml(c) +
            '"' +
            (c === selectedCat ? ' selected' : '') +
            '>' +
            escapeHtml(c) +
            (count ? ' (' + count + ')' : '') +
            '</option>'
          );
        })
        .join('');
  }
  if (subSel) {
    const scopedVideos =
      selectedCat === 'ALL'
        ? sourceVideos
        : sourceVideos.filter(v => (v.category || '').toLowerCase() === selectedCat.toLowerCase());
    const tagByLower = new Map<string, string>();
    scopedVideos.forEach(v => {
      const candidates = [
        ...(v.subCategory ? [String(v.subCategory)] : []),
        ...(Array.isArray(v.tags) ? v.tags.map((t: unknown) => String(t)) : [])
      ];
      candidates.forEach(raw => {
        const clean = raw.replace(/^#+/, '').trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (!tagByLower.has(key)) tagByLower.set(key, clean);
      });
    });
    const tagOptions = Array.from(tagByLower.values()).sort((a, b) => a.localeCompare(b));
    subSel.innerHTML =
      '<option value="ALL">Tags</option>' +
      tagOptions
        .map(t => '<option value="' + escapeHtml(t) + '"' + (t.toLowerCase() === selectedSub.toLowerCase() ? ' selected' : '') + '>' + escapeHtml(t) + '</option>')
        .join('');
  }

  const filtered = sourceVideos.filter(v => {
    if (selectedCat !== 'ALL' && (v.category || '').toLowerCase() !== selectedCat.toLowerCase()) return false;
    if (selectedSub !== 'ALL') {
      const targetLower = selectedSub.toLowerCase();
      const subMatch = String(v.subCategory || '').replace(/^#+/, '').trim().toLowerCase() === targetLower;
      const tagMatch =
        Array.isArray(v.tags) &&
        v.tags.some((t: unknown) => String(t || '').replace(/^#+/, '').trim().toLowerCase() === targetLower);
      if (!subMatch && !tagMatch) return false;
    }
    if (!query) return true;
    return [v.title, v.category, v.subCategory, ...(Array.isArray(v.tags) ? v.tags : [])]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });

  const videoCountBadgeEl = document.getElementById('videoLibraryCountBadge');
  if (videoCountBadgeEl) {
    const totalCount = sourceVideos.length;
    videoCountBadgeEl.textContent =
      filtered.length !== totalCount
        ? filtered.length + ' of ' + totalCount + ' ' + (totalCount === 1 ? 'Clip' : 'Clips') + ' Loaded'
        : totalCount + ' ' + (totalCount === 1 ? 'Clip' : 'Clips') + ' Loaded';
  }

  const displayedVideos = filtered.slice(0, ctx.videoVisibleLimit);
  const unassignedNoticeHtml =
    isPlayerView && matchedPlayer.positions.length === 0
      ? '<div class="player-film-scope-notice">' +
          'No position is assigned on your roster profile yet. Only videos sent directly by your coach are shown — ask your coach to set your position(s) to unlock position film.' +
        '</div>'
      : '';

  grid.innerHTML =
    unassignedNoticeHtml +
    (filtered.length === 0
      ? '<div style="grid-column:1/-1;text-align:center;padding:28px;color:#64748b;font-size:0.86rem;">' +
          (isPlayerView ? 'No videos match your position or coach-sent film yet.' : 'No club film clips match your filter.') +
        '</div>'
      : displayedVideos
          .map((vid, idx) => {
            const tagsHtml = (Array.isArray(vid.tags) ? vid.tags : []).map((t: string) => '<span class="tag-chip">#' + escapeHtml(t) + '</span>').join('');
            const sentMeta = vid._coachSentMeta as { notes?: string; sentBy?: string } | null | undefined;
            const watchStat = ctx.getVideoWatchCardStatus
              ? ctx.getVideoWatchCardStatus(vid)
              : { userWatched: false, userCount: 0, totalWatches: 0, uniqueWatchers: 0 };
            return (
              '<div class="lib-card">' +
                '<div class="lib-card-body">' +
                  '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">' +
                    '<span class="badge badge-navy">' + escapeHtml(vid.category || 'General') + '</span>' +
                    (vid.subCategory ? '<span class="badge badge-amber">' + escapeHtml(vid.subCategory) + '</span>' : '') +
                    (sentMeta ? '<span class="badge badge-emerald">Sent by Coach</span>' : '') +
                    (watchStat.userWatched
                      ? '<span class="badge badge-emerald">&#10003; Watched (' + watchStat.userCount + '×)</span>'
                      : '') +
                    (!isPlayerView && watchStat.totalWatches > 0
                      ? '<span class="badge badge-navy">' + watchStat.totalWatches + ' Full Watch' + (watchStat.totalWatches === 1 ? '' : 'es') + '</span>'
                      : '') +
                  '</div>' +
                  '<h3 style="margin:4px 0 8px;font-size:0.94rem;font-weight:900;color:#0A2647;">' + escapeHtml(vid.title || 'Training Video') + '</h3>' +
                  (tagsHtml ? '<div>' + tagsHtml + '</div>' : '<div style="font-size:0.72rem;color:#94a3b8;">No tags yet</div>') +
                  (sentMeta && sentMeta.notes
                    ? '<div class="player-film-coach-note"><strong>Coach Note:</strong> ' + escapeHtml(sentMeta.notes) + '</div>'
                    : '') +
                '</div>' +
                '<div class="lib-card-footer">' +
                  '<button type="button" class="btn btn-emerald btn-sm watch-lib-video-btn" data-vid-idx="' + idx + '">&#9654; Watch Video</button>' +
                  (canSendToPlayers
                    ? '<button type="button" class="btn btn-primary btn-sm send-lib-video-btn" data-vid-idx="' + idx + '">Send to Player</button>'
                    : '') +
                  (!isPlayerView
                    ? '<button type="button" class="btn btn-outline btn-sm edit-lib-video-tags-btn" data-vid-idx="' + idx + '">&#127991; Edit Tags &amp; Info</button>'
                    : '') +
                '</div>' +
              '</div>'
            );
          })
          .join('') +
        (filtered.length > displayedVideos.length
          ? '<div style="grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:12px;padding:12px 8px;">' +
              '<span style="font-size:0.78rem;font-weight:700;color:#64748b;">Showing ' + displayedVideos.length + ' of ' + filtered.length + ' clips</span>' +
              '<button type="button" id="showMoreVideosBtn" class="btn btn-outline btn-sm">Show 24 More</button>' +
            '</div>'
          : ''));

  const showMoreVideosBtn = document.getElementById('showMoreVideosBtn');
  if (showMoreVideosBtn) {
    showMoreVideosBtn.onclick = () => {
      const nextLimit = ctx.videoVisibleLimit + 24;
      ctx.setVideoVisibleLimit(nextLimit);
      renderVideoLibraryView({ ...ctx, videoVisibleLimit: nextLimit });
    };
  }

  grid.querySelectorAll('.watch-lib-video-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const item = filtered[parseInt(btn.getAttribute('data-vid-idx') || '0', 10)];
      if (item) ctx.openVideoItemInModal(item);
    };
  });

  if (canSendToPlayers) {
    grid.querySelectorAll('.send-lib-video-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const item = filtered[parseInt(btn.getAttribute('data-vid-idx') || '0', 10)];
        if (item && ctx.openSendVideoToPlayerModal) ctx.openSendVideoToPlayerModal(item);
      };
    });
  }

  if (!isPlayerView) {
    grid.querySelectorAll('.edit-lib-video-tags-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const item = filtered[parseInt(btn.getAttribute('data-vid-idx') || '0', 10)];
        if (item) ctx.openVideoMetadataModal(item);
      };
    });
  }
}
