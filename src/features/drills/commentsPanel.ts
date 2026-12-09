import {
  mergeDrillCommentArrays,
  normalizeSessionPartCommentKey,
  upsertDrillCommentInStore,
  type ClubEngagementStore
} from '../../core/engagementTracking.ts';
import type { DrillComment } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName, getLocalTodayIso } from '../../shared/utils/text.ts';
import { formatNotificationRelativeTime } from '../governance/notificationsController.ts';

const openCommentScopeKeys = new Set<string>();

export interface DrillCommentsRenderOptions {
  scopeKey: string;
  sessionId?: string | null;
  itemIdx: number;
  item: Record<string, any>;
  clubEngagement?: ClubEngagementStore | null;
  canModerate: boolean;
  canPost: boolean;
  defaultOpen?: boolean;
}

export interface DrillCommentsBindContext {
  sessionId?: string | null;
  items: Array<Record<string, any>>;
  savedSessions?: Array<Record<string, any>>;
  getClubEngagement?: () => ClubEngagementStore;
  setClubEngagement?: (next: ClubEngagementStore) => void;
  getCurrentUser: () => Record<string, any> | null;
  getCurrentUserRole: () => string;
  getActiveTeamName: () => string;
  canModerate: boolean;
  persistCurrentTeamState?: (opts?: { immediate?: boolean }) => Promise<void> | void;
  publishActivityNotification?: (input: {
    kind: 'drill_comment_added';
    teamName: string;
    entityId: string;
    entityType: 'drill';
    title: string;
    eventDate: string;
    targetRoles?: string[];
  }) => void;
  onAfterChange?: () => void;
  showToast: (msg: string) => void;
}

export function getMergedCommentsForDrillItem(
  item: Record<string, any> | null | undefined,
  clubEngagement?: ClubEngagementStore | null,
  sessionId?: string | null,
  itemIdx?: number
): DrillComment[] {
  if (!item) return [];
  const itemComments = Array.isArray(item.comments) ? item.comments : [];
  const sessionPartKey = normalizeSessionPartCommentKey(sessionId, item, itemIdx);
  const storeComments =
    sessionPartKey && clubEngagement && clubEngagement.drillComments && Array.isArray(clubEngagement.drillComments[sessionPartKey])
      ? clubEngagement.drillComments[sessionPartKey]!
      : [];
  return mergeDrillCommentArrays(itemComments, storeComments);
}

export function renderDrillCommentsPanelHtml(opts: DrillCommentsRenderOptions): string {
  const { scopeKey, sessionId, itemIdx, item, clubEngagement, canModerate, canPost, defaultOpen = false } = opts;
  const comments = getMergedCommentsForDrillItem(item, clubEngagement, sessionId, itemIdx);
  const openCount = comments.filter(c => !c.addressed).length;
  const isOpen = Boolean(defaultOpen || openCommentScopeKeys.has(scopeKey));

  const itemsHtml =
    comments.length === 0
      ? '<div class="drill-comments-empty">No player questions for this activity on this session yet.</div>'
      : comments
          .map(c => {
            const shortAuthor = formatPlayerShortName(c.authorName || 'Player');
            const isAddressed = Boolean(c.addressed);
            const roleLabel = c.authorRole ? '<span class="drill-comment-role">' + escapeHtml(c.authorRole) + '</span>' : '';
            const statusBadge = isAddressed
              ? '<span class="drill-comment-status is-addressed">&#10003; Addressed</span>'
              : '<span class="drill-comment-status is-open">Open</span>';
            const replyBlock = c.replyText
              ? '<div class="drill-comment-reply">' +
                  '<div class="drill-comment-reply-hdr">&#8618; ' +
                    escapeHtml(formatPlayerShortName(c.replyBy || 'Coach')) +
                    (c.replyAt ? ' &bull; ' + escapeHtml(formatNotificationRelativeTime(c.replyAt)) : '') +
                  '</div>' +
                  '<div class="drill-comment-reply-body">' + escapeHtml(c.replyText) + '</div>' +
                '</div>'
              : '';
            const modControls = canModerate
              ? '<div class="drill-comment-mod-row">' +
                  '<div class="drill-comment-reply-form">' +
                    '<input type="text" class="input drill-comment-reply-input" data-scope="' + escapeHtml(scopeKey) + '" data-item-idx="' + itemIdx + '" data-comment-id="' + escapeHtml(c.id) + '" placeholder="Write coach reply..." value="' + escapeHtml(c.replyText || '') + '">' +
                    '<button type="button" class="btn btn-outline btn-sm drill-comment-reply-btn" data-scope="' + escapeHtml(scopeKey) + '" data-item-idx="' + itemIdx + '" data-comment-id="' + escapeHtml(c.id) + '">Reply</button>' +
                  '</div>' +
                  '<button type="button" class="btn btn-sm ' + (isAddressed ? 'btn-outline' : 'btn-emerald') + ' drill-comment-addressed-btn" data-scope="' + escapeHtml(scopeKey) + '" data-item-idx="' + itemIdx + '" data-comment-id="' + escapeHtml(c.id) + '">' +
                    (isAddressed ? 'Reopen' : '&#10003; Mark Addressed') +
                  '</button>' +
                '</div>'
              : '';

            return (
              '<div class="drill-comment-item' + (isAddressed ? ' is-addressed' : '') + '">' +
                '<div class="drill-comment-meta">' +
                  '<div class="drill-comment-author-wrap">' +
                    '<strong>' + escapeHtml(shortAuthor) + '</strong>' +
                    roleLabel +
                  '</div>' +
                  '<div class="drill-comment-badges">' +
                    statusBadge +
                    '<span class="drill-comment-time">' + escapeHtml(formatNotificationRelativeTime(c.createdAt)) + '</span>' +
                  '</div>' +
                '</div>' +
                '<div class="drill-comment-text">' + escapeHtml(c.text) + '</div>' +
                replyBlock +
                modControls +
              '</div>'
            );
          })
          .join('');

  const composerHtml = canPost
    ? '<div class="drill-comment-composer">' +
        '<input type="text" class="input drill-comment-input" data-scope="' + escapeHtml(scopeKey) + '" data-item-idx="' + itemIdx + '" placeholder="Ask your coach a question about this activity...">' +
        '<button type="button" class="btn btn-primary btn-sm drill-comment-post-btn" data-scope="' + escapeHtml(scopeKey) + '" data-item-idx="' + itemIdx + '">Ask</button>' +
      '</div>'
    : '';

  return (
    '<details class="drill-comments-panel no-clean-preview" data-comment-scope="' +
    escapeHtml(scopeKey) +
    '"' +
    (isOpen ? ' open' : '') +
    '>' +
      '<summary class="drill-comments-summary">' +
        '<span>&#128172; Player Questions</span>' +
        '<span class="drill-comments-count-pill' +
        (openCount > 0 ? ' has-open' : '') +
        '">' +
          (comments.length === 0
            ? '0'
            : openCount > 0
              ? comments.length + ' (' + openCount + ' open)'
              : comments.length + ' resolved') +
        '</span>' +
      '</summary>' +
      '<div class="drill-comments-body">' +
        composerHtml +
        '<div class="drill-comments-list">' +
          itemsHtml +
        '</div>' +
      '</div>' +
    '</details>'
  );
}

export function bindDrillCommentsHandlers(container: HTMLElement | null, ctx: DrillCommentsBindContext): void {
  if (!container) return;

  container.querySelectorAll('.drill-comments-panel').forEach(node => {
    const details = node as HTMLDetailsElement;
    const scope = details.getAttribute('data-comment-scope') || '';
    if (!scope) return;
    details.addEventListener('toggle', () => {
      if (details.open) openCommentScopeKeys.add(scope);
      else openCommentScopeKeys.delete(scope);
    });
  });

  const persistCommentMutation = (
    targetItem: Record<string, any>,
    itemIdx: number,
    nextComment: DrillComment,
    opts: { isNewQuestion: boolean; scopeKey: string }
  ) => {
    openCommentScopeKeys.add(opts.scopeKey);
    targetItem.comments = mergeDrillCommentArrays(targetItem.comments, [nextComment]);

    const cleanSessionId = String(ctx.sessionId || '').trim();
    if (cleanSessionId && Array.isArray(ctx.savedSessions)) {
      const savedSess = ctx.savedSessions.find(s => s && s.id === cleanSessionId);
      if (savedSess && Array.isArray(savedSess.parts)) {
        const matchedSavedPart =
          savedSess.parts.find((p: any) => p && targetItem.id && p.id === targetItem.id) ||
          savedSess.parts[itemIdx];
        if (matchedSavedPart && matchedSavedPart !== targetItem) {
          matchedSavedPart.comments = mergeDrillCommentArrays(matchedSavedPart.comments, [nextComment]);
        }
        savedSess.updatedAt = Math.max(Number(savedSess.updatedAt || 0), Date.now());
      }
    }

    if (cleanSessionId && typeof ctx.getClubEngagement === 'function' && typeof ctx.setClubEngagement === 'function') {
      const sessionPartKey = normalizeSessionPartCommentKey(cleanSessionId, targetItem, itemIdx);
      if (sessionPartKey) {
        const nextStore = upsertDrillCommentInStore(ctx.getClubEngagement(), sessionPartKey, nextComment);
        ctx.setClubEngagement(nextStore);
      }
    }

    if (opts.isNewQuestion && typeof ctx.publishActivityNotification === 'function') {
      const snippet = String(nextComment.text || '').trim().slice(0, 72);
      ctx.publishActivityNotification({
        kind: 'drill_comment_added',
        teamName: ctx.getActiveTeamName() || '',
        entityId: String(cleanSessionId || targetItem.id || targetItem.title || ''),
        entityType: 'drill',
        title: (targetItem.title || 'Session Activity') + ' — ' + formatPlayerShortName(nextComment.authorName) + ': "' + snippet + '"',
        eventDate: getLocalTodayIso(),
        targetRoles: ['Club Admin', 'Head Coach', 'Assistant Coach']
      });
    }

    if (typeof ctx.persistCurrentTeamState === 'function') {
      void ctx.persistCurrentTeamState();
    }
    if (typeof ctx.onAfterChange === 'function') {
      ctx.onAfterChange();
    }
  };

  container.querySelectorAll('.drill-comment-post-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    const scope = btn.getAttribute('data-scope') || '';
    const idx = parseInt(btn.getAttribute('data-item-idx') || '-1', 10);
    const input = container.querySelector(
      '.drill-comment-input[data-scope="' + CSS.escape(scope) + '"][data-item-idx="' + idx + '"]'
    ) as HTMLInputElement | null;

    const handlePost = () => {
      const targetItem = ctx.items[idx];
      if (!targetItem || !input) return;
      const text = String(input.value || '').trim();
      if (!text) {
        ctx.showToast('Write a question first.');
        return;
      }
      const u = ctx.getCurrentUser();
      const rawName = String((u && u.displayName) || (u && u.email ? String(u.email).split('@')[0] : 'Player')).trim();
      const comment: DrillComment = {
        id: 'dc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        authorName: formatPlayerShortName(rawName),
        authorEmail: String((u && u.email) || '').trim().toLowerCase(),
        authorRole: ctx.getCurrentUserRole() || 'Player',
        text,
        addressed: false,
        createdAt: Date.now()
      };
      persistCommentMutation(targetItem, idx, comment, { isNewQuestion: true, scopeKey: scope });
      ctx.showToast('Sent question on "' + (targetItem.title || 'Activity') + '" to your coach.');
    };

    btn.onclick = handlePost;
    if (input) {
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handlePost();
        }
      });
    }
  });

  if (ctx.canModerate) {
    container.querySelectorAll('.drill-comment-reply-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      const scope = btn.getAttribute('data-scope') || '';
      const idx = parseInt(btn.getAttribute('data-item-idx') || '-1', 10);
      const cId = btn.getAttribute('data-comment-id') || '';
      const replyInput = container.querySelector(
        '.drill-comment-reply-input[data-scope="' + CSS.escape(scope) + '"][data-comment-id="' + CSS.escape(cId) + '"]'
      ) as HTMLInputElement | null;

      const handleReply = () => {
        const targetItem = ctx.items[idx];
        if (!targetItem || !replyInput) return;
        const replyText = String(replyInput.value || '').trim();
        if (!replyText) {
          ctx.showToast('Enter a reply before saving.');
          return;
        }
        const eng = typeof ctx.getClubEngagement === 'function' ? ctx.getClubEngagement() : null;
        const existing = getMergedCommentsForDrillItem(targetItem, eng, ctx.sessionId, idx).find(c => c.id === cId);
        if (!existing) return;
        const u = ctx.getCurrentUser();
        const rawAuthor = String((u && u.displayName) || (u && u.email ? String(u.email).split('@')[0] : 'Coach')).trim();
        const updated: DrillComment = Object.assign({}, existing, {
          replyText,
          replyBy: formatPlayerShortName(rawAuthor),
          replyAt: Date.now(),
          addressed: true,
          addressedBy: formatPlayerShortName(rawAuthor),
          addressedAt: Date.now()
        });
        persistCommentMutation(targetItem, idx, updated, { isNewQuestion: false, scopeKey: scope });
        ctx.showToast('Saved coach response & marked addressed.');
      };

      btn.onclick = handleReply;
      if (replyInput) {
        replyInput.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleReply();
          }
        });
      }
    });

    container.querySelectorAll('.drill-comment-addressed-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const scope = btn.getAttribute('data-scope') || '';
        const idx = parseInt(btn.getAttribute('data-item-idx') || '-1', 10);
        const cId = btn.getAttribute('data-comment-id') || '';
        const targetItem = ctx.items[idx];
        if (!targetItem) return;
        const eng = typeof ctx.getClubEngagement === 'function' ? ctx.getClubEngagement() : null;
        const existing = getMergedCommentsForDrillItem(targetItem, eng, ctx.sessionId, idx).find(c => c.id === cId);
        if (!existing) return;
        const u = ctx.getCurrentUser();
        const rawAuthor = String((u && u.displayName) || (u && u.email ? String(u.email).split('@')[0] : 'Coach')).trim();
        const nextAddressed = !existing.addressed;
        const updated: DrillComment = Object.assign({}, existing, {
          addressed: nextAddressed,
          addressedBy: formatPlayerShortName(rawAuthor),
          addressedAt: Date.now()
        });
        persistCommentMutation(targetItem, idx, updated, { isNewQuestion: false, scopeKey: scope });
        ctx.showToast(nextAddressed ? 'Question marked addressed.' : 'Question reopened.');
      };
    });
  }
}
