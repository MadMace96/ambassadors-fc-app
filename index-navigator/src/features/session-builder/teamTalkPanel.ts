import type { PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import {
  isVimeoSourceUrl,
  parseReferenceLinks,
  removeUrlFromReferenceLinks
} from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { renderBulletListHtml, parseBulletItems, serializeBulletItems } from './bulletEditor.ts';

export interface RosterGoalSummaryItem {
  text: string;
  players: string[];
  kind: 'goal' | 'focus';
}

export interface SessionFilmPoolItem {
  title: string;
  category: string;
  subCategory: string;
  cue: string;
  url: string;
  sourceLabel: string;
  sourceKind: string;
  createdAt?: number;
}

export interface TeamTalkContext {
  activeTeamName: string;
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
  getCurrentSessionParts: () => Array<SessionPart & Record<string, any>>;
  getFilmDedupeKey: (entry: Record<string, any>) => string;
  loadRecentWatchedFilms: (teamName: string) => Array<Record<string, any>>;
  removeWatchedFilmFromHistory: (entry: Record<string, any>) => void;
  openInBuilderVideoPickerModal: (partIdx: number) => void;
  openVideoItemInModal: (item: Record<string, any>) => void;
  markSessionDirty: (dirty: boolean) => void;
  renderSessionParts: () => void;
  showToast: (msg: string) => void;
}

export function getActiveRosterGoalsSummary(
  rosterPlayers: Array<PlayerRecord & Record<string, any>>
): RosterGoalSummaryItem[] {
  const grouped = new Map<string, RosterGoalSummaryItem>();
  (Array.isArray(rosterPlayers) ? rosterPlayers : []).forEach(p => {
    if (!p || !p.name) return;
    const playerLabel = String(p.name).trim();
    const goals = Array.isArray(p.developmentGoals) ? p.developmentGoals : [];
    goals.forEach(g => {
      if (!g || g.achieved || !g.text) return;
      const cleanText = String(g.text).trim();
      const key = cleanText.toLowerCase();
      if (!grouped.has(key)) {
        grouped.set(key, { text: cleanText, players: [], kind: 'goal' });
      }
      const rec = grouped.get(key)!;
      if (!rec.players.includes(playerLabel)) rec.players.push(playerLabel);
    });
    if (p.nextLevelFocus && String(p.nextLevelFocus).trim()) {
      const focusTxt = String(p.nextLevelFocus).trim();
      const key = 'focus::' + focusTxt.toLowerCase();
      if (!grouped.has(key)) {
        grouped.set(key, { text: focusTxt, players: [], kind: 'focus' });
      }
      const rec = grouped.get(key)!;
      if (!rec.players.includes(playerLabel)) rec.players.push(playerLabel);
    }
  });
  return Array.from(grouped.values()).sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'goal' ? -1 : 1;
    return b.players.length - a.players.length;
  });
}

export function getSessionWatchedFilmPool(ctx: TeamTalkContext): SessionFilmPoolItem[] {
  const parts = ctx.getCurrentSessionParts();
  const seen = new Set<string>();
  const hiddenKeys = new Set<string>();
  (Array.isArray(parts) ? parts : []).forEach(part => {
    if (part && Array.isArray(part.hiddenSessionFilms)) {
      part.hiddenSessionFilms.forEach((k: string) => {
        if (k) hiddenKeys.add(String(k));
      });
    }
  });

  const films: SessionFilmPoolItem[] = [];
  const pushFilm = (entry: SessionFilmPoolItem | null | undefined) => {
    if (!entry || !entry.title) return;
    const dedupeKey = ctx.getFilmDedupeKey(entry);
    if (!dedupeKey || seen.has(dedupeKey) || hiddenKeys.has(dedupeKey)) return;
    seen.add(dedupeKey);
    films.push(entry);
  };

  (Array.isArray(parts) ? parts : []).forEach(part => {
    const partVideos = [
      ...(Array.isArray(part.teamTalkVideos) ? part.teamTalkVideos : []),
      ...(Array.isArray(part.warmupVideos) ? part.warmupVideos : [])
    ];
    partVideos.forEach((v: Record<string, any>) =>
      pushFilm({
        title: v.title || 'Session Film Clip',
        category: v.category || 'Team Talk',
        subCategory: v.subCategory || '',
        cue: v.cue || '',
        url: v.url || '',
        sourceLabel: 'Team Talk',
        sourceKind: 'attached'
      })
    );
    parseReferenceLinks(part.referenceLinks || '').forEach(lk => {
      pushFilm({
        title: lk.label || 'Team Talk Film Link',
        category: 'Reference Link',
        subCategory: '',
        cue: '',
        url: lk.url || '',
        sourceLabel: 'Team Talk',
        sourceKind: 'refLink'
      });
    });
  });

  ctx.loadRecentWatchedFilms(ctx.activeTeamName).forEach(v => {
    pushFilm({
      title: String(v.title || ''),
      category: String(v.category || 'Film Library'),
      subCategory: String(v.subCategory || ''),
      cue: String(v.cue || ''),
      url: String(v.url || ''),
      sourceLabel: 'Watched',
      sourceKind: 'watched'
    });
  });

  const recentVeo: SessionFilmPoolItem[] = [];
  (Array.isArray(ctx.rosterPlayers) ? ctx.rosterPlayers : []).forEach(p => {
    (Array.isArray(p.veoClips) ? p.veoClips : []).forEach((c: Record<string, any>) => {
      if (!c) return;
      recentVeo.push({
        title: String(c.skillCategory || c.phase || 'Veo Clip') + ' (' + p.name + ')',
        category: String(c.phase || 'Veo Film'),
        subCategory: String(c.skillType || ''),
        cue: String(c.coachNote || ''),
        url: String(c.url || ''),
        sourceLabel: 'Player Veo',
        sourceKind: 'playerVeo',
        createdAt: Number(c.createdAt || 0)
      });
    });
  });
  recentVeo.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 6).forEach(pushFilm);

  return films.slice(0, 12);
}

export function appendCoachingLineToPartTask(
  partIdx: number,
  lineText: string,
  ctx: TeamTalkContext
): void {
  const part = ctx.getCurrentSessionParts()[partIdx];
  if (!part || !lineText) return;
  const stripped = String(lineText).replace(/^\s*[-*•]\s*/, '').trim();
  if (!stripped) return;
  const items = parseBulletItems(part.coachingPoints || '');
  if (items.some(it => it.text.toLowerCase() === stripped.toLowerCase())) {
    ctx.showToast('Already included in Coaching Points.');
    return;
  }
  items.push({ text: stripped, level: 0 });
  part.coachingPoints = serializeBulletItems(items);
  ctx.markSessionDirty(true);
  ctx.renderSessionParts();
}

export function autoDraftTeamTalkCoachingPointsTask(partIdx: number, ctx: TeamTalkContext): void {
  const part = ctx.getCurrentSessionParts()[partIdx];
  if (!part) return;
  const goalsList = getActiveRosterGoalsSummary(ctx.rosterPlayers);
  const filmPool = getSessionWatchedFilmPool(ctx);
  const lines: string[] = [];
  goalsList.slice(0, 3).forEach(g => {
    const who = g.players.slice(0, 3).join(', ');
    lines.push('[Goal Focus — ' + who + '] ' + g.text);
  });
  filmPool.slice(0, 2).forEach(f => {
    const detail = f.cue || f.category || 'Connect film concepts to live training reps';
    lines.push('[Film Watched: ' + f.title + '] ' + detail);
  });
  if (lines.length === 0) {
    ctx.showToast('Add player goals in the Roster or attach/watch a Team Talk video first.');
    return;
  }
  const existingItems = parseBulletItems(part.coachingPoints || '');
  const existingLower = new Set(existingItems.map(it => it.text.toLowerCase()));
  const newOnes = lines.filter(l => !existingLower.has(l.toLowerCase()));
  if (newOnes.length === 0) {
    ctx.showToast('Goals & film references are already in Coaching Points.');
    return;
  }
  newOnes.forEach(l => existingItems.push({ text: l, level: 0 }));
  part.coachingPoints = serializeBulletItems(existingItems);
  ctx.markSessionDirty(true);
  ctx.renderSessionParts();
  ctx.showToast('Added ' + newOnes.length + ' goal & film coaching point' + (newOnes.length === 1 ? '' : 's') + '!');
}

export function renderTeamTalkBodyHtml(
  part: SessionPart & Record<string, any>,
  idx: number,
  isReadOnly: boolean,
  goalsList: RosterGoalSummaryItem[],
  filmPool: SessionFilmPoolItem[]
): string {
  const parsedLinks = parseReferenceLinks(part.referenceLinks || '');
  const attachedVideos = [
    ...(Array.isArray(part.teamTalkVideos) ? part.teamTalkVideos : []),
    ...(Array.isArray(part.warmupVideos) ? part.warmupVideos : [])
  ];
  const goalsHtml =
    goalsList.length === 0
      ? '<div style="font-size:0.74rem;color:#64748b;">No active player development goals saved yet. Add goals in Roster &rarr; Player Profile &rarr; Goals &amp; Summary.</div>'
      : '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
        goalsList
          .slice(0, 10)
          .map((g, gIdx) => {
            const namesShort = g.players.slice(0, 2).join(', ') + (g.players.length > 2 ? ' +' + (g.players.length - 2) : '');
            return (
              '<button type="button" class="session-ref-chip add-goal-to-part-cp-btn" data-part-idx="' + idx + '" data-gidx="' + gIdx + '" title="Click to add this goal into Session Focus &amp; Team Talk">' +
                '<span style="color:#1e4e8c;font-weight:900;">+</span> ' +
                '<span>' + escapeHtml(g.text) + '</span>' +
                '<span style="font-size:0.65rem;color:#64748b;font-weight:800;">(' + escapeHtml(namesShort) + ')</span>' +
              '</button>'
            );
          })
          .join('') +
        '</div>';

  const recentFilmsHtml =
    filmPool.length === 0
      ? '<div style="font-size:0.74rem;color:#64748b;">No film watched or attached yet. Click <strong>+ Team Talk Video</strong> above to attach film for this session.</div>'
      : '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
        filmPool
          .map(
            (f, fIdx) =>
              '<div style="display:inline-flex;align-items:center;gap:3px;max-width:100%;">' +
                '<button type="button" class="session-ref-chip film-chip add-film-to-part-cp-btn" data-part-idx="' + idx + '" data-fidx="' + fIdx + '" title="Click to add film cue into Coaching Points">' +
                  '<span style="font-weight:900;">+</span> ' +
                  '<span>' + escapeHtml(f.title) + '</span>' +
                  '<span style="font-size:0.62rem;opacity:0.8;">[' + escapeHtml(f.sourceLabel) + ']</span>' +
                '</button>' +
                (f.url
                  ? '<button type="button" class="btn btn-outline btn-sm preview-teamtalk-ref-film-btn" data-fidx="' + fIdx + '" style="padding:3px 6px;font-size:0.68rem;" title="Watch this film clip">&#9654;</button>'
                  : '') +
                (!isReadOnly
                  ? '<button type="button" class="btn btn-outline btn-sm remove-session-pool-film-btn no-clean-preview" data-part-idx="' + idx + '" data-fidx="' + fIdx + '" style="padding:3px 7px;font-size:0.76rem;font-weight:900;color:#dc2626;border-color:#fecaca;" title="Remove film link">&times;</button>'
                  : '') +
              '</div>'
          )
          .join('') +
        '</div>';

  const attachedHtml =
    attachedVideos.length > 0
      ? '<div style="display:flex;flex-direction:column;gap:6px;">' +
        attachedVideos
          .map(
            (vItem, vIdx) =>
              '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#f8fafc;border:1px solid #bfdbfe;border-radius:9px;padding:7px 10px;">' +
                '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
                  '<span class="badge badge-navy">' + escapeHtml(vItem.category || 'Film') + '</span>' +
                  '<strong style="font-size:0.82rem;color:#0A2647;">' + escapeHtml(vItem.title || 'Film Clip') + '</strong>' +
                  (vItem.cue ? '<span style="font-size:0.75rem;color:#475569;font-style:italic;">— "' + escapeHtml(vItem.cue) + '"</span>' : '') +
                '</div>' +
                '<div style="display:flex;align-items:center;gap:6px;">' +
                  '<button type="button" class="btn btn-emerald btn-sm play-teamtalk-attached-video-btn" data-part-idx="' + idx + '" data-vid-idx="' + vIdx + '">&#9654; Watch Film</button>' +
                  (!isReadOnly
                    ? '<button type="button" class="btn btn-outline btn-sm remove-teamtalk-attached-video-btn no-clean-preview" data-part-idx="' + idx + '" data-vid-idx="' + vIdx + '" style="padding:3px 7px;color:#dc2626;border-color:#fecaca;" title="Remove attached film">&times;</button>'
                    : '') +
                '</div>' +
              '</div>'
          )
          .join('') +
        '</div>'
      : '';

  const ttBulletDisplay =
    renderBulletListHtml(part.coachingPoints, { boxClass: 'readonly-bullet-box cp-accent' }) ||
    '<div class="readonly-bullet-box" style="color:#64748b;font-size:0.8rem;">No coaching bullets listed.</div>';

  return (
    '<div style="padding:16px;display:flex;flex-direction:column;gap:12px;">' +
      '<div>' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
          '<label class="label" style="margin:0;">Session Focus &amp; Team Talk Coaching Points</label>' +
          (!isReadOnly
            ? '<div class="no-clean-preview" style="display:flex;flex-wrap:wrap;gap:6px;">' +
                '<button type="button" class="btn btn-outline btn-sm open-teamtalk-video-picker-btn" data-part-idx="' + idx + '" style="border-color:#0A2647;color:#0A2647;">&#127916; + Team Talk Video</button>' +
                '<button type="button" class="btn btn-emerald btn-sm auto-draft-teamtalk-cp-btn" data-part-idx="' + idx + '">&#10024; Auto-Draft from Goals &amp; Film</button>' +
              '</div>'
            : '') +
        '</div>' +
        (isReadOnly
          ? ttBulletDisplay
          : '<div class="part-bullet-mount" data-part-idx="' + idx + '" data-field="coachingPoints"></div>') +
      '</div>' +
      attachedHtml +
      (parsedLinks.length > 0
        ? '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
          parsedLinks
            .map((lk, lkIdx) => {
              const safeHref = /^https?:\/\//i.test(lk.url || '') ? lk.url : '#';
              const pillHtml = isVimeoSourceUrl(lk.url)
                ? '<button type="button" class="warmup-link-pill play-teamtalk-ref-vimeo-btn" data-part-idx="' + idx + '" data-link-idx="' + lkIdx + '">&#9654; ' + escapeHtml(lk.label) + ' (In-App)</button>'
                : '<a href="' + escapeHtml(safeHref) + '" target="_blank" rel="noopener noreferrer" class="warmup-link-pill">&#128279; ' + escapeHtml(lk.label) + ' &rarr;</a>';
              if (isReadOnly) return pillHtml;
              return (
                '<span style="display:inline-flex;align-items:center;gap:3px;">' +
                  pillHtml +
                  '<button type="button" class="btn btn-outline btn-sm remove-teamtalk-ref-link-btn no-clean-preview" data-part-idx="' + idx + '" data-link-idx="' + lkIdx + '" style="padding:2px 7px;font-size:0.74rem;font-weight:900;color:#dc2626;border-color:#fecaca;border-radius:999px;" title="Remove film link">&times;</button>' +
                '</span>'
              );
            })
            .join('') +
          '</div>'
        : '') +
      (!isReadOnly
        ? '<div class="session-ref-grid no-clean-preview" style="margin-top:2px;">' +
            '<div class="session-ref-box">' +
              '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;color:#0A2647;margin-bottom:6px;">&#127919; Player &amp; Team Goals (' + goalsList.length + ')</div>' +
              goalsHtml +
            '</div>' +
            '<div class="session-ref-box">' +
              '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;color:#065f46;margin-bottom:6px;">&#127916; Film We Watched &amp; Attached (' + filmPool.length + ')</div>' +
              recentFilmsHtml +
              '<div style="margin-top:8px;">' +
                '<input type="text" class="input part-teamtalk-links-input" data-part-idx="' + idx + '" value="' + escapeHtml(part.referenceLinks || '') + '" placeholder="Optional external video URL(s), e.g. https://vimeo.com/..." style="font-size:0.75rem;padding:5px 8px;">' +
              '</div>' +
            '</div>' +
          '</div>'
        : '') +
    '</div>'
  );
}

export function bindTeamTalkPanelEvents(
  container: HTMLElement,
  ctx: TeamTalkContext,
  goalsList: RosterGoalSummaryItem[],
  filmPool: SessionFilmPoolItem[]
): void {
  const parts = ctx.getCurrentSessionParts() as Array<Record<string, any>>;

  container.querySelectorAll('.part-teamtalk-links-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onchange = () => {
      const idx = parseInt(inp.dataset.partIdx || '-1', 10);
      if (parts[idx]) {
        parts[idx].referenceLinks = inp.value;
        ctx.markSessionDirty(true);
        ctx.renderSessionParts();
      }
    };
  });

  container.querySelectorAll('.open-teamtalk-video-picker-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => ctx.openInBuilderVideoPickerModal(parseInt(btn.getAttribute('data-part-idx') || '-1', 10));
  });

  container.querySelectorAll('.auto-draft-teamtalk-cp-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => autoDraftTeamTalkCoachingPointsTask(parseInt(btn.getAttribute('data-part-idx') || '-1', 10), ctx);
  });

  container.querySelectorAll('.add-goal-to-part-cp-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const gIdx = parseInt(btn.getAttribute('data-gidx') || '-1', 10);
      const item = goalsList[gIdx];
      if (!item) return;
      const prefix = item.kind === 'focus' ? 'Next-Level Focus' : 'Goal Focus';
      appendCoachingLineToPartTask(
        pIdx,
        '• [' + prefix + ' — ' + item.players.slice(0, 3).join(', ') + '] ' + item.text,
        ctx
      );
    };
  });

  container.querySelectorAll('.add-film-to-part-cp-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const fIdx = parseInt(btn.getAttribute('data-fidx') || '-1', 10);
      const f = filmPool[fIdx];
      if (!f) return;
      const detail = [f.category, f.cue].filter(Boolean).join(' — ');
      appendCoachingLineToPartTask(
        pIdx,
        '• [Film Watched: ' + f.title + ']' + (detail ? ' ' + detail : ' Apply key takeaways on the field'),
        ctx
      );
    };
  });

  container.querySelectorAll('.preview-teamtalk-ref-film-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const f = filmPool[parseInt(btn.getAttribute('data-fidx') || '-1', 10)];
      if (f && f.url) ctx.openVideoItemInModal(f);
    };
  });

  container.querySelectorAll('.play-teamtalk-attached-video-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const vIdx = parseInt(btn.getAttribute('data-vid-idx') || '-1', 10);
      const partObj = parts[pIdx];
      const combined = partObj
        ? [
            ...(Array.isArray(partObj.teamTalkVideos) ? partObj.teamTalkVideos : []),
            ...(Array.isArray(partObj.warmupVideos) ? partObj.warmupVideos : [])
          ]
        : [];
      const vItem = combined[vIdx];
      if (vItem) ctx.openVideoItemInModal(vItem);
    };
  });

  container.querySelectorAll('.play-teamtalk-ref-vimeo-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const lkIdx = parseInt(btn.getAttribute('data-link-idx') || '-1', 10);
      const partObj = parts[pIdx];
      const parsed = partObj ? parseReferenceLinks(partObj.referenceLinks || '') : [];
      const lk = parsed[lkIdx];
      if (lk && lk.url) {
        ctx.openVideoItemInModal({
          title: lk.label || 'Team Talk Film Clip',
          category: 'Team Talk',
          subCategory: 'Private In-App Clip',
          tags: [],
          url: lk.url
        });
      }
    };
  });

  container.querySelectorAll('.remove-session-pool-film-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const f = filmPool[parseInt(btn.getAttribute('data-fidx') || '-1', 10)];
      const partObj = parts[pIdx];
      if (!f) return;
      const targetUrl = String(f.url || '').trim();
      const targetTitleLower = String(f.title || '').trim().toLowerCase();
      let sessionChanged = false;

      ctx.removeWatchedFilmFromHistory(f);

      (Array.isArray(parts) ? parts : []).forEach(p => {
        if (!p) return;
        ['teamTalkVideos', 'warmupVideos'].forEach(arrKey => {
          if (Array.isArray(p[arrKey])) {
            const beforeLen = p[arrKey].length;
            p[arrKey] = p[arrKey].filter((v: Record<string, any>) => {
              const vUrl = String((v && v.url) || '').trim();
              const vTitle = String((v && v.title) || '').trim().toLowerCase();
              if (targetUrl && vUrl) return vUrl !== targetUrl;
              return vTitle !== targetTitleLower;
            });
            if (p[arrKey].length !== beforeLen) sessionChanged = true;
          }
        });
        if (targetUrl && p.referenceLinks) {
          const nextLinks = removeUrlFromReferenceLinks(p.referenceLinks, targetUrl);
          if (nextLinks !== p.referenceLinks) {
            p.referenceLinks = nextLinks;
            sessionChanged = true;
          }
        }
      });

      if (f.sourceKind === 'playerVeo' && partObj) {
        if (!Array.isArray(partObj.hiddenSessionFilms)) partObj.hiddenSessionFilms = [];
        const dedupeKey = ctx.getFilmDedupeKey(f);
        if (dedupeKey && !partObj.hiddenSessionFilms.includes(dedupeKey)) {
          partObj.hiddenSessionFilms.push(dedupeKey);
          sessionChanged = true;
        }
      }

      if (sessionChanged) ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Removed "' + (f.title || 'film') + '"');
    };
  });

  container.querySelectorAll('.remove-teamtalk-ref-link-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const lkIdx = parseInt(btn.getAttribute('data-link-idx') || '-1', 10);
      const partObj = parts[pIdx];
      if (!partObj) return;
      const parsed = parseReferenceLinks(partObj.referenceLinks || '');
      const lk = parsed[lkIdx];
      if (!lk) return;
      partObj.referenceLinks = removeUrlFromReferenceLinks(partObj.referenceLinks || '', lk.url);
      ctx.removeWatchedFilmFromHistory({ title: lk.label, url: lk.url });
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Removed "' + (lk.label || 'link') + '"');
    };
  });

  container.querySelectorAll('.remove-teamtalk-attached-video-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const vIdx = parseInt(btn.getAttribute('data-vid-idx') || '-1', 10);
      const partObj = parts[pIdx];
      if (!partObj) return;
      const ttLen = Array.isArray(partObj.teamTalkVideos) ? partObj.teamTalkVideos.length : 0;
      if (vIdx < ttLen && Array.isArray(partObj.teamTalkVideos)) {
        partObj.teamTalkVideos.splice(vIdx, 1);
      } else if (Array.isArray(partObj.warmupVideos)) {
        partObj.warmupVideos.splice(vIdx - ttLen, 1);
      }
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });
}
