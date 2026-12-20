import { FORMATIONS } from '../../shared/constants.ts';
import { apiAuthFetch } from '../../core/apiAuthFetch.ts';
import { getTeamDocSlug } from '../../core/snapshotMerge.ts';
import { escapeHtml, parseIcsCalendarText, resolveEffectiveSessionCoachName } from '../../shared/utils/index.ts';
import { createTeamTalkStandardPart } from '../session-builder/templates.ts';

export interface CalendarFeedSyncDeps {
  getActiveTeamName: () => string;
  getSavedSessions: () => any[];
  getSavedGames: () => any[];
  saveCalendarEventsBatchToTeam: (
    targetTeam: string,
    sessionsToAdd: any[],
    gamesToAdd: any[]
  ) => Promise<{ addedSessions: number; addedGames: number }>;
  closeCalBulkModal: () => void;
  showToast: (msg: string) => void;
}

export function createCalendarFeedSyncController(deps: CalendarFeedSyncDeps) {
  let parsedSyncEventsPreview: any[] = [];
  const getSavedCalFeedsKey = (teamName?: string) =>
    'afc_saved_cal_feeds_' + getTeamDocSlug(teamName || deps.getActiveTeamName() || 'club');

  const loadSavedCalFeeds = (teamName?: string): string[] => {
    try {
      const raw = JSON.parse(localStorage.getItem(getSavedCalFeedsKey(teamName)) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  };

  const saveCalFeedUrl = (teamName: string, url: string) => {
    if (!url) return;
    const feeds = loadSavedCalFeeds(teamName).filter(u => u !== url);
    feeds.unshift(url);
    try {
      localStorage.setItem(getSavedCalFeedsKey(teamName), JSON.stringify(feeds.slice(0, 6)));
    } catch {
      // ignore storage quota errors
    }
  };

  const renderSavedCalFeeds = () => {
    const listEl = document.getElementById('calSyncSavedFeedsList');
    const targetTeam =
      (document.getElementById('calSyncTeamSelect') as HTMLSelectElement | null)?.value || deps.getActiveTeamName();
    if (!listEl) return;
    const feeds = loadSavedCalFeeds(targetTeam);
    listEl.innerHTML =
      feeds.length === 0
        ? ''
        : '<span style="font-size:0.68rem;font-weight:700;color:#64748b;align-self:center;">Saved Feeds:</span>' +
          feeds
            .map(
              (u, idx) =>
                '<button type="button" class="btn btn-outline btn-sm saved-cal-feed-chip" data-fidx="' +
                idx +
                '" style="font-size:0.68rem;padding:2px 8px;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">&#8635; ' +
                escapeHtml(u.replace(/^https?:\/\//i, '')) +
                '</button>'
            )
            .join('');
    listEl.querySelectorAll('.saved-cal-feed-chip').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        const urlInp = document.getElementById('calSyncUrlInput') as HTMLInputElement | null;
        if (urlInp) urlInp.value = feeds[parseInt((btn as HTMLElement).dataset.fidx || '0', 10)] || '';
        const fetchBtn = document.getElementById('calSyncFetchUrlBtn');
        if (fetchBtn) (fetchBtn as HTMLElement).click();
      };
    });
  };

  const renderCalSyncPreview = () => {
    const secEl = document.getElementById('calSyncPreviewSection');
    const sumEl = document.getElementById('calSyncPreviewSummary');
    const listEl = document.getElementById('calSyncPreviewList');
    if (!secEl || !sumEl || !listEl) return;
    if (parsedSyncEventsPreview.length === 0) {
      secEl.style.display = 'none';
      return;
    }
    secEl.style.display = 'block';
    const activeTeam = deps.getActiveTeamName();
    const targetTeam = (document.getElementById('calSyncTeamSelect') as HTMLSelectElement | null)?.value || activeTeam;
    let existingSessions = deps.getSavedSessions();
    let existingGames = deps.getSavedGames();
    if (targetTeam && targetTeam !== activeTeam) {
      try {
        const snap = JSON.parse(localStorage.getItem('afc_team_state_' + targetTeam) || 'null');
        if (snap) {
          existingSessions = Array.isArray(snap.sessions) ? snap.sessions : [];
          existingGames = Array.isArray(snap.games) ? snap.games : [];
        }
      } catch {
        // ignore parse errors
      }
    }
    const existingUids = new Set([
      ...existingSessions.map(s => s.externalUid).filter(Boolean),
      ...existingGames.map(g => g.externalUid).filter(Boolean)
    ]);
    const existingSigs = new Set([
      ...existingSessions.map(s => s.date + '::' + String(s.title || '').trim().toLowerCase()),
      ...existingGames.map(g => g.date + '::' + String(g.opponent || '').trim().toLowerCase())
    ]);

    let newCount = 0;
    listEl.innerHTML = parsedSyncEventsPreview
      .map((ev, idx) => {
        const isDupe =
          (ev.externalUid && existingUids.has(ev.externalUid)) ||
          existingSigs.has(ev.date + '::' + String(ev.title || '').trim().toLowerCase());
        if (ev.selected === undefined) ev.selected = !isDupe;
        if (!isDupe) newCount++;
        return (
          '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:6px 9px;">' +
            '<label style="display:flex;align-items:center;gap:7px;flex:1;min-width:200px;cursor:pointer;">' +
              '<input type="checkbox" class="cal-sync-row-cb" data-idx="' + idx + '"' + (ev.selected ? ' checked' : '') + '>' +
              '<span style="font-size:0.75rem;font-weight:800;color:#0A2647;">' +
                escapeHtml(ev.date) +
                (ev.time ? ' • ' + escapeHtml(ev.time) : '') +
              '</span>' +
              '<span style="font-size:0.77rem;font-weight:700;color:#334155;">' + escapeHtml(ev.title) + '</span>' +
              (isDupe ? '<span class="badge badge-amber" style="font-size:0.6rem;">Already on Calendar</span>' : '') +
            '</label>' +
            '<button type="button" class="badge ' +
              (ev.kind === 'game' ? 'badge-emerald' : 'badge-navy') +
              ' toggle-sync-ev-kind-btn" data-idx="' +
              idx +
              '" style="border:none;cursor:pointer;" title="Click to switch between Training Session and Game">' +
              (ev.kind === 'game' ? 'GAME' : 'SESSION') +
              ' &#8644;' +
            '</button>' +
          '</div>'
        );
      })
      .join('');
    sumEl.textContent =
      parsedSyncEventsPreview.length +
      ' parsed event' +
      (parsedSyncEventsPreview.length === 1 ? '' : 's') +
      ' (' +
      newCount +
      ' new)';

    listEl.querySelectorAll('.cal-sync-row-cb').forEach(cb => {
      (cb as HTMLInputElement).onchange = () => {
        parsedSyncEventsPreview[parseInt((cb as HTMLElement).dataset.idx || '0', 10)].selected = (cb as HTMLInputElement).checked;
      };
    });
    listEl.querySelectorAll('.toggle-sync-ev-kind-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        const idx = parseInt((btn as HTMLElement).dataset.idx || '0', 10);
        parsedSyncEventsPreview[idx].kind = parsedSyncEventsPreview[idx].kind === 'game' ? 'session' : 'game';
        renderCalSyncPreview();
      };
    });
  };

  const calSyncTeamSel = document.getElementById('calSyncTeamSelect');
  if (calSyncTeamSel) {
    (calSyncTeamSel as HTMLSelectElement).onchange = () => {
      renderSavedCalFeeds();
      renderCalSyncPreview();
    };
  }
  const calSyncKindSel = document.getElementById('calSyncKindModeSelect') as HTMLSelectElement | null;
  if (calSyncKindSel) {
    calSyncKindSel.onchange = () => {
      const mode = calSyncKindSel.value;
      parsedSyncEventsPreview.forEach(ev => {
        if (mode === 'game') ev.kind = 'game';
        else if (mode === 'session') ev.kind = 'session';
        else ev.kind = /\b(vs\.?|versus|game|match|scrimmage|cup|league|tournament|fixture)\b/i.test(ev.title || '') ? 'game' : 'session';
      });
      renderCalSyncPreview();
    };
  }

  const handleParseSyncText = (text: string) => {
    const kindMode = ((document.getElementById('calSyncKindModeSelect') as HTMLSelectElement | null)?.value || 'auto') as any;
    const targetTeam = (document.getElementById('calSyncTeamSelect') as HTMLSelectElement | null)?.value || deps.getActiveTeamName();
    const items = parseIcsCalendarText(text, kindMode, targetTeam);
    if (items.length === 0) {
      deps.showToast('No schedule events detected. Try pasting game lines (Date, Time, vs Opponent) or uploading an .ics / .html file.');
      return;
    }
    parsedSyncEventsPreview = items;
    renderCalSyncPreview();
    deps.showToast('Parsed ' + items.length + ' event' + (items.length === 1 ? '' : 's') + ' — review & click Import Selected.');
  };

  const fetchFeedBtn = document.getElementById('calSyncFetchUrlBtn') as HTMLButtonElement | null;
  if (fetchFeedBtn) {
    fetchFeedBtn.onclick = async () => {
      let rawUrl = ((document.getElementById('calSyncUrlInput') as HTMLInputElement | null)?.value || '').trim();
      const corsBox = document.getElementById('calSyncCorsNotice');
      if (corsBox) corsBox.style.display = 'none';
      if (!rawUrl) return deps.showToast('Paste a calendar .ics, webcal://, or schedule page URL first.');
      if (/^webcal:\/\//i.test(rawUrl)) rawUrl = rawUrl.replace(/^webcal:\/\//i, 'https://');
      const teamName = (document.getElementById('calSyncTeamSelect') as HTMLSelectElement | null)?.value || deps.getActiveTeamName();
      const origLabel = fetchFeedBtn.textContent || 'Fetch';
      fetchFeedBtn.disabled = true;
      fetchFeedBtn.textContent = 'Fetching...';

      try {
        let payload: any = null;
        try {
          const proxyResp = await apiAuthFetch('/api/fetch-calendar?url=' + encodeURIComponent(rawUrl), { cache: 'no-store' });
          if (proxyResp.ok) payload = await proxyResp.json();
        } catch {
          // fallback to direct fetch below
        }

        if (payload && payload.requiresAuth) {
          if (corsBox) {
            corsBox.style.display = 'block';
            corsBox.innerHTML =
              '<strong>Login-Protected Portal Detected</strong> (e.g. National 1 League requires your account login to view <code>' +
              escapeHtml(rawUrl) +
              '</code>):<br>' +
              '1. Open your schedule page while logged in, highlight/copy the schedule (<code>Ctrl+A</code> then <code>Ctrl+C</code>), and paste it into <strong>Paste Copied Website Schedule</strong> below.<br>' +
              '2. <em>Or</em> save the logged-in page (<code>Ctrl+S</code> &rarr; Webpage HTML) and upload the <code>.html</code> file below.';
          }
          return;
        }

        let text = payload && typeof payload.text === 'string' ? payload.text : '';
        if (!text) {
          const directResp = await fetch(rawUrl, { cache: 'no-store' });
          if (!directResp.ok) throw new Error('HTTP ' + directResp.status);
          text = await directResp.text();
        }
        saveCalFeedUrl(teamName, rawUrl);
        renderSavedCalFeeds();
        handleParseSyncText(text);
      } catch {
        if (corsBox) {
          corsBox.style.display = 'block';
          corsBox.innerHTML =
            'Could not read that schedule URL directly (login wall or site restriction). <strong>Quick Workaround:</strong> Copy the schedule text from the logged-in page and paste it below, or save the page as <code>.html</code> / export <code>.ics</code> and upload it below.';
        }
      } finally {
        fetchFeedBtn.disabled = false;
        fetchFeedBtn.textContent = origLabel;
      }
    };
  }

  const syncFileInp = document.getElementById('calSyncFileInput') as HTMLInputElement | null;
  if (syncFileInp) {
    syncFileInp.onchange = () => {
      const file = syncFileInp.files && syncFileInp.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => handleParseSyncText(String(reader.result || ''));
      reader.readAsText(file);
    };
  }

  const syncParsePasteBtn = document.getElementById('calSyncParsePasteBtn');
  if (syncParsePasteBtn) {
    syncParsePasteBtn.onclick = () => {
      const txt = (document.getElementById('calSyncPasteInput') as HTMLTextAreaElement | null)?.value || '';
      handleParseSyncText(txt);
    };
  }

  const selectNewSyncBtn = document.getElementById('calSyncSelectAllBtn');
  if (selectNewSyncBtn) {
    selectNewSyncBtn.onclick = () => {
      parsedSyncEventsPreview.forEach(ev => {
        ev.selected = undefined;
      });
      renderCalSyncPreview();
    };
  }

  const importSyncBtn = document.getElementById('calSyncImportSelectedBtn');
  if (importSyncBtn) {
    importSyncBtn.onclick = async () => {
      const targetTeam = ((document.getElementById('calSyncTeamSelect') as HTMLSelectElement | null)?.value || deps.getActiveTeamName() || '').trim();
      if (!targetTeam) return deps.showToast('Select or join a team first.');
      const picked = parsedSyncEventsPreview.filter(ev => ev.selected);
      if (picked.length === 0) return deps.showToast('Check at least one event to import.');
      const tsBase = Date.now();
      const coachName = resolveEffectiveSessionCoachName((document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value);
      const formVal = (document.getElementById('gameFormationSelect') as HTMLSelectElement | null)?.value || '4-4-2 Flat';
      const slots = FORMATIONS[formVal] || FORMATIONS['4-2-2'];
      const sessionsToAdd: any[] = [];
      const gamesToAdd: any[] = [];

      picked.forEach((ev, idx) => {
        if (ev.kind === 'game') {
          gamesToAdd.push({
            id: 'game_' + tsBase + '_' + idx,
            externalUid: ev.externalUid || '',
            team: targetTeam,
            opponent: String(ev.title || 'TBD Opponent').replace(/^vs\.?\s*/i, '').trim() || 'TBD Opponent',
            date: ev.date,
            time: ev.time || '10:00 AM',
            location: ev.location || 'Field 1',
            goalsFor: 0,
            goalsAgainst: 0,
            formation: formVal,
            lineups: {
              1: slots.map((s, i) => ({ id: 'h1_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' })),
              2: slots.map((s, i) => ({ id: 'h2_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }))
            },
            subLogs: [],
            halftimeTalk: '',
            postGameNotes: '',
            isPlaceholder: true,
            updatedAt: tsBase,
            attendanceSnapshot: []
          });
        } else {
          sessionsToAdd.push({
            id: 'sess_' + tsBase + '_' + idx,
            externalUid: ev.externalUid || '',
            team: targetTeam,
            title: ev.title || 'Training Session',
            date: ev.date,
            time: ev.time || '',
            coach: coachName,
            sessionCoachingPoints: '',
            parts: [createTeamTalkStandardPart()],
            isPlaceholder: true,
            updatedAt: tsBase,
            attendanceSnapshot: []
          });
        }
      });

      const counts = await deps.saveCalendarEventsBatchToTeam(targetTeam, sessionsToAdd, gamesToAdd);
      deps.closeCalBulkModal();
      deps.showToast('Imported ' + counts.addedSessions + ' session(s) and ' + counts.addedGames + ' game(s) into ' + targetTeam + '!');
    };
  }

  return { renderSavedCalFeeds, renderCalSyncPreview };
}
