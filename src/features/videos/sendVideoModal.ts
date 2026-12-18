import type { PlayerRecord, PublishNotificationInput, TeamFilmLinkRecord } from '../../shared/contracts.ts';
import { sanitizeExternalHttpUrl } from '../../shared/utils/media.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { notifyTargetedPlayer } from '../governance/notificationFilter.ts';
import { getVideoIdentityKey, resolveVideoCanonicalUrl } from './positionVideoFilter.ts';
import {
  buildSendVideoPlayerPool,
  collectPositionFilterOptions,
  filterAndSortSendVideoPlayers,
  upsertTeamFilmLinksInSnapshot,
  type SendVideoFilterState,
  type SendVideoPlayerEntry,
  type SendVideoSortKey
} from './sendVideoFilters.ts';

export interface SendVideoModalContext {
  activeTeamName: string;
  userTeams?: string[];
  currentUser: Record<string, any> | null;
  rosterPlayers: PlayerRecord[];
  teamFilmLinks: TeamFilmLinkRecord[];
  userAccessRegistry?: Record<string, any>;
  cloudSnapshots?: Record<string, any>;
  saveTeamSnapshotLocally?: (teamName: string, snapshot: Record<string, any>) => void;
  writeMergedTeamSnapshotToCloud?: (teamName: string, snapshot: Record<string, any>) => Promise<void> | void;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  onPersistTeamState: () => Promise<void> | void;
  onRefreshFilmTab: () => void;
  showToast: (msg: string, opts?: { kind?: 'error' | 'warning' | 'info' }) => void;
}

const MODAL_ID = 'sendLibraryVideoModalBackdrop';

function ensureModalRoot(): HTMLElement {
  let backdrop = document.getElementById(MODAL_ID);
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.id = MODAL_ID;
  backdrop.className = 'modal-backdrop send-video-backdrop';
  backdrop.innerHTML =
    '<div class="modal-card send-video-card" role="dialog" aria-modal="true" aria-labelledby="sendVideoModalHeading"></div>';
  document.body.appendChild(backdrop);
  return backdrop;
}

export function openSendLibraryVideoToPlayerModal(
  vidItem: Record<string, any>,
  ctx: SendVideoModalContext
): void {
  const safeUrl = sanitizeExternalHttpUrl(resolveVideoCanonicalUrl(vidItem));
  if (!safeUrl) {
    ctx.showToast('This clip needs a valid http/https video URL before sending.', { kind: 'warning' });
    return;
  }

  const videoCategory = String(vidItem.category || '').trim();
  const vidKey = getVideoIdentityKey(safeUrl);
  const libId = vidItem.id ? String(vidItem.id) : '';
  const activeTeamName = String(ctx.activeTeamName || '').trim();

  const { pool, teamsWithPlayers } = buildSendVideoPlayerPool({
    activeTeamName,
    userTeams: ctx.userTeams,
    rosterPlayers: ctx.rosterPlayers,
    teamFilmLinks: ctx.teamFilmLinks,
    cloudSnapshots: ctx.cloudSnapshots,
    videoCategory,
    vidKey,
    libraryVideoId: libId
  });

  if (pool.length === 0) {
    ctx.showToast('No players on ' + (activeTeamName || 'your teams') + ' roster yet.', { kind: 'warning' });
    return;
  }

  const poolByKey = new Map<string, SendVideoPlayerEntry>();
  pool.forEach(entry => poolByKey.set(entry.key, entry));

  const hasMultipleTeams = teamsWithPlayers.length > 1;
  const hasAnyPositionMatch =
    Boolean(videoCategory) &&
    videoCategory.toLowerCase() !== 'culture' &&
    pool.some(entry => entry.isMatched);

  const defaultTeam = activeTeamName && teamsWithPlayers.includes(activeTeamName) ? activeTeamName : 'ALL';
  const filters: SendVideoFilterState = {
    searchQuery: '',
    teamFilter: defaultTeam,
    positionFilter: 'ALL',
    sortBy: 'name_asc'
  };

  const { groups: positionGroups, tags: positionTags } = collectPositionFilterOptions(pool);
  const selectedKeys = new Set<string>();
  const backdrop = ensureModalRoot();
  const card = backdrop.querySelector('.send-video-card') as HTMLElement | null;
  if (!card) return;

  const closeModal = () => {
    backdrop.classList.remove('open');
    card.innerHTML = '';
    document.removeEventListener('keydown', onKeyDown, true);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closeModal();
  };

  const getFilteredEntries = () => filterAndSortSendVideoPlayers(pool, filters);

  const syncConfirmBtn = () => {
    const btn = document.getElementById('sendVideoConfirmBtn') as HTMLButtonElement | null;
    if (!btn) return;
    btn.disabled = selectedKeys.size === 0;
    btn.textContent = selectedKeys.size > 0 ? 'Send Video (' + selectedKeys.size + ')' : 'Send Video';
  };

  const syncSearchClearBtn = () => {
    const clearBtn = document.getElementById('sendVideoSearchClearBtn') as HTMLButtonElement | null;
    if (clearBtn) clearBtn.style.display = filters.searchQuery.trim() ? 'inline-flex' : 'none';
  };

  const hasActiveFilters = () =>
    Boolean(filters.searchQuery.trim()) ||
    filters.teamFilter !== defaultTeam ||
    filters.positionFilter !== 'ALL' ||
    filters.sortBy !== 'name_asc';

  const renderPlayersAndQuickRow = () => {
    const quickRow = document.getElementById('sendVideoQuickRow');
    const listEl = document.getElementById('sendVideoPlayersList');
    if (!quickRow || !listEl) return;

    const visibleEntries = getFilteredEntries();
    const scopedMatchEntries = visibleEntries.filter(entry => entry.isMatched);
    const allMatchEntriesInTeam = pool.filter(
      entry => (filters.teamFilter === 'ALL' || entry.teamName === filters.teamFilter) && entry.isMatched
    );
    const matchTargetEntries =
      filters.positionFilter === 'ALL' && !filters.searchQuery.trim()
        ? allMatchEntriesInTeam
        : scopedMatchEntries;
    const showMatchBtn = hasAnyPositionMatch && matchTargetEntries.length > 0;
    const showTeamInRows = filters.teamFilter === 'ALL' || filters.teamFilter !== activeTeamName;

    quickRow.innerHTML =
      (showMatchBtn
        ? '<button type="button" id="sendVideoSelectMatchBtn" class="btn btn-outline btn-sm">Select ' +
            escapeHtml(videoCategory) + ' (' + matchTargetEntries.length + ')' +
          '</button>'
        : '') +
      '<button type="button" id="sendVideoSelectAllBtn" class="btn btn-outline btn-sm"' +
        (visibleEntries.length === 0 ? ' disabled' : '') + '>' +
        (filters.searchQuery.trim() || filters.positionFilter !== 'ALL'
          ? 'Select Shown (' + visibleEntries.length + ')'
          : 'Select All (' + visibleEntries.length + ')') +
      '</button>' +
      '<button type="button" id="sendVideoClearBtn" class="btn btn-outline btn-sm">Clear' +
        (selectedKeys.size > 0 ? ' (' + selectedKeys.size + ')' : '') +
      '</button>' +
      (hasActiveFilters()
        ? '<button type="button" id="sendVideoResetFiltersBtn" class="btn btn-outline btn-sm send-video-reset-btn">Reset Filters</button>'
        : '');

    if (visibleEntries.length === 0) {
      listEl.innerHTML =
        '<div class="send-video-empty-state">' +
          '<div class="send-video-empty-title">No players match your filters.</div>' +
          '<div class="send-video-empty-sub">Try clearing your search or picking another team or position.</div>' +
        '</div>';
    } else {
      listEl.innerHTML = visibleEntries
        .map(entry => {
          const isChecked = selectedKeys.has(entry.key);
          const metaParts: string[] = [];
          if (showTeamInRows) metaParts.push(entry.teamName);
          metaParts.push(entry.cleanPositions.length ? entry.cleanPositions.join(', ') : 'No positions set');
          if (entry.isMatched) metaParts.push('Position match');
          if (entry.wasSent) metaParts.push('Already sent');
          return (
            '<label class="send-video-player-row' + (isChecked ? ' is-selected' : '') + '">' +
              '<input type="checkbox" class="send-video-player-cb" data-pkey="' + escapeHtml(entry.key) + '"' +
                (isChecked ? ' checked' : '') + ' />' +
              '<div class="send-video-player-info">' +
                '<div class="send-video-player-name">' +
                  (entry.player.jerseyNumber
                    ? '<span class="send-video-jersey">#' + escapeHtml(entry.player.jerseyNumber) + '</span>'
                    : '') +
                  '<span>' + escapeHtml(entry.player.name) + '</span>' +
                '</div>' +
                '<div class="send-video-player-pos">' + escapeHtml(metaParts.join(' • ')) + '</div>' +
              '</div>' +
            '</label>'
          );
        })
        .join('');
    }

    listEl.querySelectorAll('.send-video-player-cb').forEach(node => {
      const cb = node as HTMLInputElement;
      cb.onchange = () => {
        const key = cb.getAttribute('data-pkey') || '';
        if (!key) return;
        if (cb.checked) selectedKeys.add(key);
        else selectedKeys.delete(key);
        cb.closest('.send-video-player-row')?.classList.toggle('is-selected', cb.checked);
        const clearBtn = document.getElementById('sendVideoClearBtn');
        if (clearBtn) clearBtn.textContent = selectedKeys.size > 0 ? 'Clear (' + selectedKeys.size + ')' : 'Clear';
        syncConfirmBtn();
      };
    });

    document.getElementById('sendVideoSelectMatchBtn')?.addEventListener('click', () => {
      matchTargetEntries.forEach(entry => selectedKeys.add(entry.key));
      renderPlayersAndQuickRow();
      syncConfirmBtn();
    });

    document.getElementById('sendVideoSelectAllBtn')?.addEventListener('click', () => {
      visibleEntries.forEach(entry => selectedKeys.add(entry.key));
      renderPlayersAndQuickRow();
      syncConfirmBtn();
    });

    document.getElementById('sendVideoClearBtn')?.addEventListener('click', () => {
      selectedKeys.clear();
      renderPlayersAndQuickRow();
      syncConfirmBtn();
    });

    document.getElementById('sendVideoResetFiltersBtn')?.addEventListener('click', () => {
      filters.searchQuery = '';
      filters.teamFilter = defaultTeam;
      filters.positionFilter = 'ALL';
      filters.sortBy = 'name_asc';
      const searchEl = document.getElementById('sendVideoSearchInput') as HTMLInputElement | null;
      const teamEl = document.getElementById('sendVideoTeamFilter') as HTMLSelectElement | null;
      const posEl = document.getElementById('sendVideoPositionFilter') as HTMLSelectElement | null;
      const sortEl = document.getElementById('sendVideoSortSelect') as HTMLSelectElement | null;
      if (searchEl) searchEl.value = '';
      if (teamEl) teamEl.value = filters.teamFilter;
      if (posEl) posEl.value = filters.positionFilter;
      if (sortEl) sortEl.value = filters.sortBy;
      syncSearchClearBtn();
      renderPlayersAndQuickRow();
    });
  };

  const posOptionsHtml =
    '<option value="ALL">All Positions</option>' +
    (hasAnyPositionMatch
      ? '<option value="__MATCH__">Matched: ' + escapeHtml(videoCategory) + '</option>'
      : '') +
    (positionGroups.length > 0
      ? '<optgroup label="Position Groups">' +
          positionGroups.map(g => '<option value="group:' + escapeHtml(g) + '">' + escapeHtml(g) + '</option>').join('') +
        '</optgroup>'
      : '') +
    (positionTags.length > 0
      ? '<optgroup label="Specific Tags">' +
          positionTags.map(t => '<option value="tag:' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>').join('') +
        '</optgroup>'
      : '');

  const teamOptionsHtml =
    '<option value="ALL"' + (filters.teamFilter === 'ALL' ? ' selected' : '') + '>All Teams (' + teamsWithPlayers.length + ')</option>' +
    teamsWithPlayers
      .map(t => '<option value="' + escapeHtml(t) + '"' + (filters.teamFilter === t ? ' selected' : '') + '>' + escapeHtml(t) + '</option>')
      .join('');

  card.innerHTML =
    '<div class="send-video-header">' +
      '<div>' +
        '<h3 id="sendVideoModalHeading" class="send-video-title">Send Video to Players</h3>' +
        '<p class="send-video-sub">' + escapeHtml(vidItem.title || 'Training Video') + '</p>' +
      '</div>' +
      '<button type="button" id="sendVideoCloseBtn" class="btn btn-outline btn-sm" aria-label="Close">&times;</button>' +
    '</div>' +
    '<div class="send-video-clip-meta">' +
      '<span class="badge badge-navy">' + escapeHtml(videoCategory || 'Club Library') + '</span>' +
      (vidItem.subCategory ? '<span class="badge badge-amber">' + escapeHtml(vidItem.subCategory) + '</span>' : '') +
    '</div>' +
    '<div class="send-video-controls">' +
      '<div class="send-video-search-wrap">' +
        '<input type="search" id="sendVideoSearchInput" class="input send-video-search-input" placeholder="Search name, jersey #, or position..." autocomplete="off" aria-label="Search players by name" />' +
        '<button type="button" id="sendVideoSearchClearBtn" class="send-video-search-clear" style="display:none;" aria-label="Clear search">&times;</button>' +
      '</div>' +
      '<div class="send-video-filter-grid">' +
        '<select id="sendVideoTeamFilter" class="select send-video-filter-select" aria-label="Filter by team">' +
          teamOptionsHtml +
        '</select>' +
        '<select id="sendVideoPositionFilter" class="select send-video-filter-select" aria-label="Filter by position">' +
          posOptionsHtml +
        '</select>' +
        '<select id="sendVideoSortSelect" class="select send-video-filter-select" aria-label="Sort players">' +
          '<option value="name_asc">Sort: Name (A–Z)</option>' +
          '<option value="name_desc">Sort: Name (Z–A)</option>' +
          '<option value="jersey_asc">Sort: Jersey #</option>' +
          '<option value="position_asc">Sort: Position</option>' +
          (hasMultipleTeams ? '<option value="team_asc">Sort: Team</option>' : '') +
          (hasAnyPositionMatch ? '<option value="match_first">Sort: Match First</option>' : '') +
        '</select>' +
      '</div>' +
    '</div>' +
    '<div id="sendVideoQuickRow" class="send-video-quick-row"></div>' +
    '<div id="sendVideoPlayersList" class="send-video-players-list"></div>' +
    '<div class="send-video-note-wrap">' +
      '<label class="label" for="sendVideoCoachingNoteInput">Coaching Note (Optional)</label>' +
      '<textarea id="sendVideoCoachingNoteInput" class="textarea" rows="2" placeholder="Focus on scanning before receiving or specific timestamps..."></textarea>' +
    '</div>' +
    '<div class="send-video-footer">' +
      '<button type="button" id="sendVideoCancelBtn" class="btn btn-outline btn-sm">Cancel</button>' +
      '<button type="button" id="sendVideoConfirmBtn" class="btn btn-emerald btn-sm" disabled>Send Video</button>' +
    '</div>';

  renderPlayersAndQuickRow();
  syncConfirmBtn();

  const searchInput = document.getElementById('sendVideoSearchInput') as HTMLInputElement | null;
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      filters.searchQuery = searchInput.value;
      syncSearchClearBtn();
      renderPlayersAndQuickRow();
    });
  }
  document.getElementById('sendVideoSearchClearBtn')?.addEventListener('click', () => {
    filters.searchQuery = '';
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    syncSearchClearBtn();
    renderPlayersAndQuickRow();
  });
  document.getElementById('sendVideoTeamFilter')?.addEventListener('change', e => {
    filters.teamFilter = (e.target as HTMLSelectElement).value || 'ALL';
    renderPlayersAndQuickRow();
  });
  document.getElementById('sendVideoPositionFilter')?.addEventListener('change', e => {
    filters.positionFilter = (e.target as HTMLSelectElement).value || 'ALL';
    renderPlayersAndQuickRow();
  });
  document.getElementById('sendVideoSortSelect')?.addEventListener('change', e => {
    filters.sortBy = ((e.target as HTMLSelectElement).value || 'name_asc') as SendVideoSortKey;
    renderPlayersAndQuickRow();
  });
  document.getElementById('sendVideoCloseBtn')?.addEventListener('click', closeModal);
  document.getElementById('sendVideoCancelBtn')?.addEventListener('click', closeModal);

  document.getElementById('sendVideoConfirmBtn')?.addEventListener('click', () => {
    if (selectedKeys.size === 0) return;
    const coachingNote = (document.getElementById('sendVideoCoachingNoteInput') as HTMLTextAreaElement | null)?.value.trim() || '';
    const now = Date.now();
    const todayIso = getLocalTodayIso();
    const vidTitle = String(vidItem.title || 'Assigned Library Video').trim();
    const createdByName = String(ctx.currentUser?.displayName || '').trim() || 'Coach';
    const createdByEmail = String(ctx.currentUser?.email || '').trim().toLowerCase();
    const defaultNote = videoCategory ? 'Assigned from Club Library (' + videoCategory + ')' : 'Assigned by Coach';

    const recipients: SendVideoPlayerEntry[] = [];
    selectedKeys.forEach(key => {
      const entry = poolByKey.get(key);
      if (entry) recipients.push(entry);
    });

    const externalByTeam = new Map<string, Array<{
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
    }>>();
    let activeTeamTouched = false;

    recipients.forEach((entry, offset) => {
      const player = entry.player;
      const pName = String(player.name || '').trim();
      const stamp = now + offset;
      const generatedId = 'tf_' + stamp + '_' + Math.random().toString(36).slice(2, 7);
      let savedId = generatedId;

      if (entry.teamName === activeTeamName) {
        activeTeamTouched = true;
        const existing = ctx.teamFilmLinks.find(
          l =>
            l &&
            String(l.playerName || '').trim().toLowerCase() === pName.toLowerCase() &&
            (getVideoIdentityKey(l.url) === vidKey || (libId && l.libraryVideoId === libId))
        );
        savedId = existing ? existing.id : generatedId;
        if (existing) {
          existing.teamName = activeTeamName || existing.teamName;
          existing.title = vidTitle;
          existing.url = safeUrl;
          existing.notes = coachingNote || existing.notes || defaultNote;
          existing.eventDate = todayIso;
          existing.sourceCategory = videoCategory || existing.sourceCategory;
          existing.libraryVideoId = libId || existing.libraryVideoId;
          existing.updatedAt = stamp;
        } else {
          ctx.teamFilmLinks.unshift({
            id: savedId,
            teamName: activeTeamName || undefined,
            title: vidTitle,
            url: safeUrl,
            playerName: pName,
            category: 'Personal Review',
            libraryVideoId: libId || undefined,
            sourceCategory: videoCategory || undefined,
            eventDate: todayIso,
            notes: coachingNote || defaultNote,
            createdByName,
            createdByEmail,
            createdAt: stamp,
            updatedAt: stamp
          });
        }
      } else {
        const list = externalByTeam.get(entry.teamName) || [];
        list.push({
          playerName: pName,
          savedId,
          vidTitle,
          safeUrl,
          vidKey,
          libId,
          videoCategory,
          coachingNote,
          defaultNote,
          todayIso,
          createdByName,
          createdByEmail,
          stamp
        });
        externalByTeam.set(entry.teamName, list);
      }

      notifyTargetedPlayer(ctx.publishActivityNotification, {
        kind: 'player_film_posted',
        entityType: 'player_film',
        entityId: savedId,
        title: 'Coach sent you a video: ' + vidTitle,
        teamName: entry.teamName,
        player,
        userAccessRegistry: ctx.userAccessRegistry,
        requiredLibraryAccess: 'videos',
        eventDate: todayIso
      });
    });

    externalByTeam.forEach((entries, teamName) => {
      upsertTeamFilmLinksInSnapshot({
        teamName,
        entries,
        cloudSnapshots: ctx.cloudSnapshots,
        saveTeamSnapshotLocally: ctx.saveTeamSnapshotLocally,
        writeMergedTeamSnapshotToCloud: ctx.writeMergedTeamSnapshotToCloud
      });
    });

    closeModal();
    if (activeTeamTouched) {
      void ctx.onPersistTeamState();
    }
    ctx.onRefreshFilmTab();
    ctx.showToast(
      'Sent "' + vidTitle + '" to ' + recipients.length + ' player' + (recipients.length === 1 ? '' : 's') + '!'
    );
  });

  backdrop.classList.add('open');
  backdrop.onclick = e => {
    if (e.target === backdrop) closeModal();
  };
  document.addEventListener('keydown', onKeyDown, true);
}
