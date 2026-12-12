import type { PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import {
  isVimeoSourceUrl,
  parseReferenceLinks,
  removeUrlFromReferenceLinks
} from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { appendRichBulletLines, renderBulletListHtml } from './bulletEditor.ts';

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
  const res = appendRichBulletLines(part.coachingPoints || '', [stripped]);
  if (res.addedCount === 0) {
    ctx.showToast('Already included in Coaching Points.');
    return;
  }
  part.coachingPoints = res.html;
  ctx.markSessionDirty(true);
  ctx.renderSessionParts();
}

export function renderTeamTalkBodyHtml(
  part: SessionPart & Record<string, any>,
  idx: number,
  isReadOnly: boolean,
  _goalsList: RosterGoalSummaryItem[] = [],
  _filmPool: SessionFilmPoolItem[] = []
): string {
  const parsedLinks = parseReferenceLinks(part.referenceLinks || '');
  const attachedVideos = [
    ...(Array.isArray(part.teamTalkVideos) ? part.teamTalkVideos : []),
    ...(Array.isArray(part.warmupVideos) ? part.warmupVideos : [])
  ];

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
        ? '<div class="no-clean-preview">' +
            '<input type="text" class="input part-teamtalk-links-input" data-part-idx="' + idx + '" value="' + escapeHtml(part.referenceLinks || '') + '" placeholder="Optional external video URL(s), e.g. https://vimeo.com/..." style="font-size:0.75rem;padding:6px 9px;">' +
          '</div>'
        : '') +
    '</div>'
  );
}

export function bindTeamTalkPanelEvents(
  container: HTMLElement,
  ctx: TeamTalkContext,
  _goalsList: RosterGoalSummaryItem[] = [],
  _filmPool: SessionFilmPoolItem[] = []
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
