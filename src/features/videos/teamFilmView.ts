import type { PlayerRecord, PublishNotificationInput, TeamFilmLinkRecord } from '../../shared/contracts.ts';
import { isEmbeddableVideoSource, sanitizeExternalHttpUrl } from '../../shared/utils/media.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { notifyTargetedPlayer } from '../governance/notificationFilter.ts';
import { syncFilmSubTabsView, type ClubHubSubTab } from './clubHubSubTabs.ts';
import { renderVideoLibraryView } from './libraryView.ts';
import { getPositionScopedVideosForPlayer, resolveMatchedRosterPlayerForVideos } from './positionVideoFilter.ts';

const TEAM_FILM_CATEGORIES = ['Team Film', 'Match Review', 'Personal Review'];

let editingLinkId: string | null = null;
let searchQuery = '';
let categoryFilter = 'ALL';
let myClipsOnly = false;
let myClipsAutoKey = '';
let lastRenderedTeamName = '';

function normalizeTeamFilmCategory(raw?: string): string {
  const clean = String(raw || '').trim();
  const lower = clean.toLowerCase();
  if (!lower || lower === 'team film' || lower === 'training clip') return 'Team Film';
  if (lower === 'match review' || lower === 'match film') return 'Match Review';
  if (lower === 'personal review' || lower === '1-on-1 feedback') return 'Personal Review';
  return clean;
}

function scopeTeamFilmLinks(links: TeamFilmLinkRecord[] | null | undefined, activeTeamName: string): TeamFilmLinkRecord[] {
  const arr = Array.isArray(links) ? links : [];
  const teamNorm = String(activeTeamName || '').trim().toLowerCase();
  if (!teamNorm) return arr;
  return arr.filter(link => {
    if (!link) return false;
    const linkTeamNorm = String(link.teamName || '').trim().toLowerCase();
    return !linkTeamNorm || linkTeamNorm === teamNorm;
  });
}

export interface TeamFilmLibraryContext {
  activeTeamName: string;
  userTeams: string[];
  currentUser: Record<string, any> | null;
  currentUserRole: string;
  rosterPlayers: PlayerRecord[];
  teamFilmLinks: TeamFilmLinkRecord[];
  deletedTeamFilmIds: Record<string, number>;
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  onSelectTeam: (teamName: string) => void;
  onMoveLinkToTeam?: (link: TeamFilmLinkRecord, targetTeamName: string, fromTeamName: string) => Promise<void> | void;
  onPersistTeamState: () => Promise<void> | void;
  onRefreshFilmTab: () => void;
  openVideoItemInModal: (item: Record<string, any>) => void;
  openCustomConfirmModal: (opts: {
    title?: string;
    message?: string;
    confirmBtnClass?: string;
    confirmLabel?: string;
    onConfirm?: () => void;
  }) => void;
  copyTextToClipboard: (text: string) => void;
  showToast: (msg: string, opts?: { kind?: 'error' | 'warning' | 'info' }) => void;
}

export type { ClubHubSubTab };

export interface FilmWorkspaceContext extends TeamFilmLibraryContext {
  activeFilmSubTab: ClubHubSubTab;
  setActiveFilmSubTab: (tab: ClubHubSubTab) => void;
  canAccessDrills?: boolean;
  drillsCount?: number;
  onSubTabChanged?: (tab: ClubHubSubTab) => void;
  userLibraryAccess: { drills: boolean; videos: boolean };
  videoLibrary: Array<Record<string, any>>;
  drillLibrary: Array<Record<string, any>>;
  videoVisibleLimit: number;
  setVideoVisibleLimit: (val: number) => void;
  openVideoMetadataModal: (item: Record<string, any>) => void;
  openSendVideoToPlayerModal?: (item: Record<string, any>) => void;
  getVideoWatchCardStatus?: (item: Record<string, any>) => {
    userWatched: boolean;
    userCount: number;
    totalWatches: number;
    uniqueWatchers: number;
  };
}

function resolveMatchedRosterName(currentUser: Record<string, any> | null, rosterPlayers: PlayerRecord[]): string {
  if (!currentUser || !Array.isArray(rosterPlayers)) return '';
  const email = String(currentUser.email || '').trim().toLowerCase();
  const display = String(currentUser.displayName || '').trim().toLowerCase();
  if (email) {
    const byEmail = rosterPlayers.find(p => String(p?.email || '').trim().toLowerCase() === email);
    if (byEmail?.name) return String(byEmail.name).trim();
  }
  if (display) {
    const byName = rosterPlayers.find(p => String(p?.name || '').trim().toLowerCase() === display);
    if (byName?.name) return String(byName.name).trim();
  }
  return '';
}

function extractUrlHost(safeUrl: string): string {
  if (!safeUrl) return '';
  try {
    return new URL(safeUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function buildRosterPlayerNames(rosterPlayers: PlayerRecord[], extraName = ''): string[] {
  const set = new Set<string>();
  (Array.isArray(rosterPlayers) ? rosterPlayers : []).forEach(p => {
    const n = String(p?.name || '').trim();
    if (n) set.add(n);
  });
  if (extraName.trim()) set.add(extraName.trim());
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function filterAndSortTeamLinks(
  links: TeamFilmLinkRecord[],
  isPlayerView: boolean,
  matchedPlayerName: string
): TeamFilmLinkRecord[] {
  const q = searchQuery.trim().toLowerCase();
  const matchedLower = matchedPlayerName.toLowerCase();
  return links
    .filter(link => {
      if (!link) return false;
      const pName = String(link.playerName || '').trim();
      const cat = normalizeTeamFilmCategory(link.category);
      if (isPlayerView && myClipsOnly && matchedLower && pName.toLowerCase() !== matchedLower) return false;
      if (categoryFilter !== 'ALL' && cat !== categoryFilter) return false;
      if (!q) return true;
      return [link.title, pName, cat, link.category, link.notes, link.url].join(' ').toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const dateCmp = String(b.eventDate || '').localeCompare(String(a.eventDate || ''));
      return dateCmp !== 0 ? dateCmp : Number(b.updatedAt || 0) - Number(a.updatedAt || 0);
    });
}

export { syncFilmSubTabsView };

function renderTeamFilmCardsMarkup(
  ctx: TeamFilmLibraryContext,
  filtered: TeamFilmLinkRecord[],
  totalCount: number,
  isPlayerView: boolean
): string {
  if (!ctx.activeTeamName) {
    return '<div class="team-film-empty">Join or select a team to view and share personal review links.</div>';
  }
  if (totalCount === 0) {
    return (
      '<div class="team-film-empty">' +
        '<p>No review links saved for ' + escapeHtml(ctx.activeTeamName) + ' yet.</p>' +
        (!isPlayerView
          ? '<button type="button" id="teamFilmEmptyAddBtn" class="btn btn-emerald btn-sm">+ Add First Review Link</button>'
          : '') +
      '</div>'
    );
  }
  if (filtered.length === 0) {
    return (
      '<div class="team-film-empty">' +
        '<p>No review links match your active filters.</p>' +
        '<button type="button" id="teamFilmClearFiltersBtn" class="btn btn-outline btn-sm">Clear Filters</button>' +
      '</div>'
    );
  }
  return filtered
    .map(link => {
      const safeUrl = sanitizeExternalHttpUrl(link.url);
      const embeddable = Boolean(safeUrl && isEmbeddableVideoSource(safeUrl));
      const metaParts = [
        normalizeTeamFilmCategory(link.category),
        link.playerName || 'Whole Team',
        link.eventDate || '',
        extractUrlHost(safeUrl)
      ].filter(Boolean);
      const idAttr = escapeHtml(link.id);
      return (
        '<article class="team-film-card">' +
          '<div class="team-film-card-body">' +
            '<div class="team-film-meta tabular-nums">' + metaParts.map(p => escapeHtml(p)).join(' &middot; ') + '</div>' +
            '<h3 class="team-film-card-title">' + escapeHtml(link.title || 'Review Link') + '</h3>' +
            (link.notes ? '<p class="team-film-card-notes">' + escapeHtml(link.notes) + '</p>' : '') +
          '</div>' +
          '<div class="team-film-card-actions">' +
            (embeddable
              ? '<button type="button" class="btn btn-emerald btn-sm team-film-watch-btn" data-tf-id="' + idAttr + '">&#9654; Watch</button>'
              : safeUrl
                ? '<a href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-emerald btn-sm">Open Review Link &#8599;</a>'
                : '') +
            (!isPlayerView
              ? '<button type="button" class="btn btn-outline btn-sm team-film-edit-btn" data-tf-id="' + idAttr + '">Edit</button>'
              : '') +
          '</div>' +
        '</article>'
      );
    })
    .join('');
}

function bindTeamFilmCardHandlers(grid: HTMLElement, ctx: TeamFilmLibraryContext, links: TeamFilmLinkRecord[]): void {
  const emptyAddBtn = document.getElementById('teamFilmEmptyAddBtn');
  if (emptyAddBtn) {
    emptyAddBtn.onclick = () => {
      editingLinkId = '__new__';
      renderTeamFilmLibraryView(ctx);
    };
  }
  const clearBtn = document.getElementById('teamFilmClearFiltersBtn');
  if (clearBtn) {
    clearBtn.onclick = () => {
      searchQuery = '';
      categoryFilter = 'ALL';
      myClipsOnly = false;
      renderTeamFilmLibraryView(ctx);
    };
  }
  grid.querySelectorAll('.team-film-watch-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const link = links.find(l => l.id === btn.getAttribute('data-tf-id'));
      if (link) {
        ctx.openVideoItemInModal({
          id: link.id,
          title: link.title,
          url: sanitizeExternalHttpUrl(link.url),
          category: normalizeTeamFilmCategory(link.category),
          tags: []
        });
      }
    };
  });
  grid.querySelectorAll('.team-film-edit-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      editingLinkId = btn.getAttribute('data-tf-id');
      renderTeamFilmLibraryView(ctx);
      document.getElementById('teamFilmEditorPanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
  });
}

export function renderTeamFilmLibraryView(ctx: TeamFilmLibraryContext): void {
  const mount = document.getElementById('teamFilmLibraryMount');
  if (!mount) return;

  const teamKey = String(ctx.activeTeamName || '').trim().toLowerCase();
  if (teamKey !== lastRenderedTeamName) {
    lastRenderedTeamName = teamKey;
    editingLinkId = null;
    searchQuery = '';
    categoryFilter = 'ALL';
    myClipsOnly = false;
  }

  const isPlayerView = ctx.currentUserRole === 'Player';
  const hasTeam = Boolean(ctx.activeTeamName);
  const links = scopeTeamFilmLinks(ctx.teamFilmLinks, ctx.activeTeamName);
  const matchedPlayerName = isPlayerView ? resolveMatchedRosterName(ctx.currentUser, ctx.rosterPlayers) : '';
  const autoKey = (String(ctx.currentUser?.email || '') + '|' + ctx.activeTeamName).toLowerCase();
  if (isPlayerView && autoKey !== myClipsAutoKey) {
    myClipsAutoKey = autoKey;
    myClipsOnly = Boolean(
      matchedPlayerName && links.some(l => String(l.playerName || '').trim().toLowerCase() === matchedPlayerName.toLowerCase())
    );
  }
  if (!isPlayerView) myClipsOnly = false;

  const teamOptions = Array.from(new Set([...(ctx.userTeams || []), ctx.activeTeamName].filter(Boolean)));
  const editingRecord = editingLinkId && editingLinkId !== '__new__' ? links.find(l => l.id === editingLinkId) || null : null;
  if (editingLinkId && editingLinkId !== '__new__' && !editingRecord) editingLinkId = null;
  const showEditor = Boolean(!isPlayerView && hasTeam && editingLinkId !== null);
  const rosterNames = buildRosterPlayerNames(ctx.rosterPlayers, editingRecord?.playerName || '');
  const editorCategory = editingRecord ? normalizeTeamFilmCategory(editingRecord.category) : 'Team Film';
  const editorTeam = (editingRecord?.teamName && teamOptions.includes(editingRecord.teamName))
    ? editingRecord.teamName
    : ctx.activeTeamName;
  const filtered = filterAndSortTeamLinks(links, isPlayerView, matchedPlayerName);

  mount.innerHTML =
    '<div class="card team-film-shell">' +
      '<div class="card-header team-film-header">' +
        '<div class="team-film-title-group">' +
          '<h2 class="team-film-heading">Team Library</h2>' +
          '<select id="teamFilmTeamSelect" class="select team-film-team-select" aria-label="Select Team for Team Library">' +
            (teamOptions.length === 0
              ? '<option value="">No Teams Assigned</option>'
              : teamOptions.map(t => '<option value="' + escapeHtml(t) + '"' + (t === ctx.activeTeamName ? ' selected' : '') + '>' + escapeHtml(t) + '</option>').join('')) +
          '</select>' +
          '<span class="team-film-count-meta tabular-nums">' + links.length + ' Review ' + (links.length === 1 ? 'Link' : 'Links') + '</span>' +
        '</div>' +
        (!isPlayerView && hasTeam
          ? '<button type="button" id="addTeamFilmLinkBtn" class="btn btn-emerald btn-sm">+ Add Review Link</button>'
          : '') +
      '</div>' +
      '<div class="card-body">' +
        '<p class="team-film-sub">Team-specific match reviews, team film, and 1-on-1 personal player review links.</p>' +
        (showEditor
          ? '<div id="teamFilmEditorPanel" class="team-film-editor-card">' +
              '<div class="team-film-editor-title">' + (editingRecord ? 'Edit Review Link' : 'Add Review Link') + '</div>' +
              '<div class="team-film-editor-grid">' +
                '<div><label class="label" for="teamFilmTitleInput">Title *</label><input type="text" id="teamFilmTitleInput" class="input" placeholder="e.g. Match vs Northside — Highlights" value="' + escapeHtml(editingRecord?.title || '') + '" /></div>' +
                '<div><label class="label" for="teamFilmUrlInput">Review URL *</label><input type="url" id="teamFilmUrlInput" class="input" placeholder="https://app.veo.co/... or YouTube / Vimeo / Drive" value="' + escapeHtml(editingRecord?.url || '') + '" /></div>' +
                (teamOptions.length > 0
                  ? '<div><label class="label" for="teamFilmEditorTeamSelect">Team</label><select id="teamFilmEditorTeamSelect" class="select">' +
                      teamOptions.map(t => '<option value="' + escapeHtml(t) + '"' + (t === editorTeam ? ' selected' : '') + '>' + escapeHtml(t) + '</option>').join('') +
                    '</select></div>'
                  : '') +
                '<div><label class="label" for="teamFilmCategorySelect">Category</label><select id="teamFilmCategorySelect" class="select">' +
                  TEAM_FILM_CATEGORIES.map(c => '<option value="' + escapeHtml(c) + '"' + (editorCategory === c ? ' selected' : '') + '>' + escapeHtml(c) + '</option>').join('') +
                '</select></div>' +
                '<div><label class="label" for="teamFilmPlayerSelect">Player (Optional)</label><select id="teamFilmPlayerSelect" class="select"><option value="">Whole Team / General</option>' +
                  rosterNames.map(n => '<option value="' + escapeHtml(n) + '"' + ((editingRecord?.playerName || '') === n ? ' selected' : '') + '>' + escapeHtml(n) + '</option>').join('') +
                '</select></div>' +
                '<div><label class="label" for="teamFilmDateInput">Date</label><input type="date" id="teamFilmDateInput" class="input" value="' + escapeHtml(editingRecord?.eventDate || getLocalTodayIso()) + '" /></div>' +
              '</div>' +
              '<div style="margin-top:10px;"><label class="label" for="teamFilmNotesInput">Coaching Notes</label><textarea id="teamFilmNotesInput" class="textarea" rows="2" placeholder="Key timestamps, scanning habits, or 1-on-1 feedback...">' + escapeHtml(editingRecord?.notes || '') + '</textarea></div>' +
              '<div class="team-film-editor-actions">' +
                '<button type="button" id="saveTeamFilmLinkBtn" class="btn btn-emerald btn-sm">Save Link</button>' +
                '<button type="button" id="cancelTeamFilmLinkBtn" class="btn btn-outline btn-sm">Cancel</button>' +
                (editingRecord
                  ? '<button type="button" id="deleteTeamFilmLinkBtn" class="btn btn-danger btn-sm team-film-editor-del-btn">Delete</button>'
                  : '') +
              '</div>' +
            '</div>'
          : '') +
        (hasTeam && links.length > 0
          ? '<div class="team-film-filter-bar">' +
              '<input type="text" id="teamFilmSearchInput" class="input team-film-search-input" placeholder="Search review links, notes..." value="' + escapeHtml(searchQuery) + '" />' +
              '<select id="teamFilmCategoryFilter" class="select team-film-filter-select" aria-label="Filter by review type"><option value="ALL">All Categories</option>' +
                TEAM_FILM_CATEGORIES.map(c => '<option value="' + escapeHtml(c) + '"' + (categoryFilter === c ? ' selected' : '') + '>' + escapeHtml(c) + '</option>').join('') +
              '</select>' +
              (isPlayerView && matchedPlayerName
                ? '<button type="button" id="teamFilmMyClipsBtn" class="team-film-toggle-btn' + (myClipsOnly ? ' active' : '') + '" aria-pressed="' + String(myClipsOnly) + '">My Clips Only</button>'
                : '') +
            '</div>'
          : '') +
        '<div id="teamFilmGrid" class="team-film-grid">' + renderTeamFilmCardsMarkup(ctx, filtered, links.length, isPlayerView) + '</div>' +
      '</div>' +
    '</div>';

  const teamSel = document.getElementById('teamFilmTeamSelect') as HTMLSelectElement | null;
  if (teamSel) {
    teamSel.onchange = () => {
      if (teamSel.value) {
        editingLinkId = null;
        ctx.onSelectTeam(teamSel.value);
      }
    };
  }
  const addBtn = document.getElementById('addTeamFilmLinkBtn');
  if (addBtn) addBtn.onclick = () => { editingLinkId = editingLinkId === '__new__' ? null : '__new__'; renderTeamFilmLibraryView(ctx); };
  const cancelBtn = document.getElementById('cancelTeamFilmLinkBtn');
  if (cancelBtn) cancelBtn.onclick = () => { editingLinkId = null; renderTeamFilmLibraryView(ctx); };
  const deleteBtn = document.getElementById('deleteTeamFilmLinkBtn');
  if (deleteBtn && editingRecord) {
    deleteBtn.onclick = () => {
      const id = editingRecord.id;
      ctx.openCustomConfirmModal({
        title: 'Delete Review Link',
        message: 'Remove "' + (editingRecord.title || 'Review Link') + '" from ' + (ctx.activeTeamName || 'this team') + '?',
        confirmBtnClass: 'btn btn-danger btn-sm',
        confirmLabel: 'Delete',
        onConfirm: () => {
          ctx.deletedTeamFilmIds[id] = Date.now();
          const idx = ctx.teamFilmLinks.findIndex(l => l.id === id);
          if (idx >= 0) ctx.teamFilmLinks.splice(idx, 1);
          editingLinkId = null;
          void ctx.onPersistTeamState();
          ctx.onRefreshFilmTab();
        }
      });
    };
  }
  const saveBtn = document.getElementById('saveTeamFilmLinkBtn');
  if (saveBtn) {
    saveBtn.onclick = () => {
      const title = (document.getElementById('teamFilmTitleInput') as HTMLInputElement | null)?.value.trim() || '';
      const rawUrl = (document.getElementById('teamFilmUrlInput') as HTMLInputElement | null)?.value.trim() || '';
      const safeUrl = sanitizeExternalHttpUrl(rawUrl);
      if (!title) return ctx.showToast('Please enter a title for this review link.');
      if (!safeUrl) return ctx.showToast('Please enter a valid http/https review link URL.');
      const now = Date.now();
      const targetTeam = (document.getElementById('teamFilmEditorTeamSelect') as HTMLSelectElement | null)?.value.trim() || ctx.activeTeamName;
      const playerName = (document.getElementById('teamFilmPlayerSelect') as HTMLSelectElement | null)?.value.trim() || '';
      const category = normalizeTeamFilmCategory((document.getElementById('teamFilmCategorySelect') as HTMLSelectElement | null)?.value.trim() || 'Team Film');
      const eventDate = (document.getElementById('teamFilmDateInput') as HTMLInputElement | null)?.value.trim() || getLocalTodayIso();
      const notes = (document.getElementById('teamFilmNotesInput') as HTMLTextAreaElement | null)?.value.trim() || '';
      const wasNew = !editingRecord;
      const prevPlayer = editingRecord ? String(editingRecord.playerName || '').trim() : '';
      const savedId = editingRecord ? editingRecord.id : 'tf_' + now + '_' + Math.random().toString(36).slice(2, 7);
      const movingToOtherTeam = Boolean(targetTeam && targetTeam !== ctx.activeTeamName);

      if (movingToOtherTeam && typeof ctx.onMoveLinkToTeam === 'function') {
        const movedRecord: TeamFilmLinkRecord = {
          id: savedId,
          teamName: targetTeam,
          title,
          url: safeUrl,
          playerName: wasNew || targetTeam === ctx.activeTeamName ? playerName : '',
          category,
          libraryVideoId: editingRecord?.libraryVideoId,
          sourceCategory: editingRecord?.sourceCategory,
          eventDate,
          notes,
          createdByName: editingRecord?.createdByName || String(ctx.currentUser?.displayName || '').trim(),
          createdByEmail: editingRecord?.createdByEmail || String(ctx.currentUser?.email || '').trim().toLowerCase(),
          createdAt: editingRecord?.createdAt || now,
          updatedAt: now
        };
        editingLinkId = null;
        void ctx.onMoveLinkToTeam(movedRecord, targetTeam, ctx.activeTeamName);
        return;
      }

      if (editingRecord) {
        Object.assign(editingRecord, {
          teamName: ctx.activeTeamName || undefined,
          title,
          url: safeUrl,
          playerName,
          category,
          eventDate,
          notes,
          updatedAt: now
        });
      } else {
        ctx.teamFilmLinks.unshift({
          id: savedId,
          teamName: ctx.activeTeamName || undefined,
          title, url: safeUrl, playerName, category, eventDate, notes,
          createdByName: String(ctx.currentUser?.displayName || '').trim(),
          createdByEmail: String(ctx.currentUser?.email || '').trim().toLowerCase(),
          createdAt: now, updatedAt: now
        });
      }
      if (playerName && (wasNew || prevPlayer !== playerName)) {
        const matched = ctx.rosterPlayers.find(p => p && String(p.name || '').trim().toLowerCase() === playerName.toLowerCase()) || { name: playerName };
        notifyTargetedPlayer(ctx.publishActivityNotification, {
          kind: 'player_film_posted',
          entityType: 'player_film',
          entityId: savedId,
          title: 'New Film Posted for ' + playerName + ': ' + title,
          teamName: ctx.activeTeamName,
          player: matched,
          userAccessRegistry: ctx.userAccessRegistry,
          requiredLibraryAccess: 'videos',
          eventDate
        });
      } else if (!playerName && wasNew) {
        ctx.publishActivityNotification?.({
          kind: 'video_posted',
          teamName: ctx.activeTeamName || '',
          entityId: savedId,
          entityType: 'player_film',
          title: 'New Team Film Posted: ' + title,
          eventDate,
          requiredLibraryAccess: 'videos'
        });
      }
      editingLinkId = null;
      void ctx.onPersistTeamState();
      ctx.onRefreshFilmTab();
      ctx.showToast(editingRecord ? 'Saved film link updates!' : 'Saved film link to Team Library!');
    };
  }
  const grid = document.getElementById('teamFilmGrid');
  if (grid) bindTeamFilmCardHandlers(grid, ctx, links);
  const searchEl = document.getElementById('teamFilmSearchInput') as HTMLInputElement | null;
  if (searchEl && grid) {
    searchEl.oninput = () => {
      searchQuery = searchEl.value;
      const next = filterAndSortTeamLinks(links, isPlayerView, matchedPlayerName);
      grid.innerHTML = renderTeamFilmCardsMarkup(ctx, next, links.length, isPlayerView);
      bindTeamFilmCardHandlers(grid, ctx, links);
    };
  }
  const cFilter = document.getElementById('teamFilmCategoryFilter') as HTMLSelectElement | null;
  if (cFilter) cFilter.onchange = () => { categoryFilter = cFilter.value; renderTeamFilmLibraryView(ctx); };
  const myBtn = document.getElementById('teamFilmMyClipsBtn');
  if (myBtn) myBtn.onclick = () => { myClipsOnly = !myClipsOnly; renderTeamFilmLibraryView(ctx); };
}

export function renderFilmWorkspaceView(ctx: FilmWorkspaceContext): void {
  const canDrills = Boolean(ctx.canAccessDrills);
  let activeSub: ClubHubSubTab = ctx.activeFilmSubTab;
  if (!canDrills && activeSub === 'drills') activeSub = 'club';
  if (activeSub !== ctx.activeFilmSubTab) ctx.setActiveFilmSubTab(activeSub);
  const scopedLinks = scopeTeamFilmLinks(ctx.teamFilmLinks, ctx.activeTeamName);
  renderVideoLibraryView(ctx);
  const matchedForCount =
    ctx.currentUserRole === 'Player'
      ? resolveMatchedRosterPlayerForVideos(ctx.currentUser, ctx.rosterPlayers, ctx.userAccessRegistry)
      : null;
  const clubCount =
    ctx.currentUserRole === 'Player' && matchedForCount
      ? getPositionScopedVideosForPlayer({
          videoLibrary: ctx.videoLibrary,
          drillLibrary: ctx.drillLibrary,
          teamFilmLinks: scopedLinks,
          activeTeamName: ctx.activeTeamName,
          playerPositions: matchedForCount.positions,
          playerName: matchedForCount.playerName
        }).length
      : ctx.videoLibrary.length;
  syncFilmSubTabsView({
    activeSubTab: activeSub,
    canAccessDrills: canDrills,
    clubCount,
    teamCount: scopedLinks.length,
    drillsCount: typeof ctx.drillsCount === 'number' ? ctx.drillsCount : ctx.drillLibrary.length,
    onSelectSubTab: tab => {
      ctx.setActiveFilmSubTab(tab);
      renderFilmWorkspaceView({ ...ctx, activeFilmSubTab: tab });
      ctx.onSubTabChanged?.(tab);
    }
  });
  renderTeamFilmLibraryView(ctx);
}
