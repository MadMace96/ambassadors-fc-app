import {
  mergeDrillCommentArrays,
  normalizeDrillCommentKey,
  upsertDrillCommentInStore,
  type ClubEngagementStore
} from '../../core/engagementTracking.ts';
import type { DrillComment } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName, getLocalTodayIso } from '../../shared/utils/text.ts';
import { formatNotificationRelativeTime } from '../governance/notificationsController.ts';

const openCommentScopeKeys = new Set<string>();

export interface DrillCommentsRenderOptions {
  scopeKey: string;
  itemIdx: number;
  item: Record<string, any>;
  drillLibrary?: Array<Record<string, any>>;
  clubEngagement?: ClubEngagementStore | null;
  canModerate: boolean;
  canPost: boolean;
  defaultOpen?: boolean;
}

export interface DrillCommentsBindContext {
  items: Array<Record<string, any>>;
  drillLibrary?: Array<Record<string, any>>;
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

export function findMatchingDrillInLibrary(
  drillLibrary: Array<Record<string, any>> | undefined,
  targetItem: Record<string, any> | null | undefined
): Record<string, any> | null {
  if (!targetItem || !Array.isArray(drillLibrary) || drillLibrary.length === 0) return null;
  const targetId = String(targetItem.drillId || targetItem.id || '').trim().toLowerCase();
  if (targetId && !targetId.startsWith('part_')) {
    const byId = drillLibrary.find(d => d && String(d.id || '').trim().toLowerCase() === targetId);
    if (byId) return byId;
  }
  const targetTitle = String(targetItem.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!targetTitle) return null;
  const exactTitle = drillLibrary.find(
    d => d && String(d.title || '').trim().toLowerCase().replace(/\s+/g, ' ') === targetTitle
  );
  if (exactTitle) return exactTitle;
  const stripped = targetTitle.replace(/^station\s*\d+\s*[—-]\s*/i, '').trim();
  if (stripped && stripped !== targetTitle) {
    return (
      drillLibrary.find(
        d => d && String(d.title || '').trim().toLowerCase().replace(/\s+/g, ' ') === stripped
      ) || null
    );
  }
  return null;
}

export function getMergedCommentsForDrillItem(
  item: Record<string, any> | null | undefined,
  drillLibrary?: Array<Record<string, any>>,
  clubEngagement?: ClubEngagementStore | null
): DrillComment[] {
  if (!item) return [];
  const matchedDrill = findMatchingDrillInLibrary(drillLibrary, item);
  const keys = Array.from(
    new Set([normalizeDrillCommentKey(item), normalizeDrillCommentKey(matchedDrill)].filter(Boolean))
  );
  const storeComments: DrillComment[] = [];
  if (clubEngagement && clubEngagement.drillComments) {
    keys.forEach(k => {
      const list = clubEngagement.drillComments![k];
      if (Array.isArray(list)) storeComments.push(...list);
    });
  }
  const combined1 = mergeDrillCommentArrays(
    Array.isArray(item.comments) ? item.comments : [],
    matchedDrill && Array.isArray(matchedDrill.comments) ? matchedDrill.comments : []
  );
  return mergeDrillCommentArrays(combined1, storeComments);
}

export function renderDrillCommentsPanelHtml(opts: DrillCommentsRenderOptions): string {
  const { scopeKey, itemIdx, item, drillLibrary, clubEngagement, canModerate, canPost, defaultOpen = false } = opts;
  const comments = getMergedCommentsForDrillItem(item, drillLibrary, clubEngagement);
  const openCount = comments.filter(c => !c.addressed).length;
  const isOpen = Boolean(defaultOpen || openCommentScopeKeys.has(scopeKey));

  const itemsHtml =
    comments.length === 0
      ? '<div class="drill-comments-empty">No questions or coaching notes on this drill yet.</div>'
      : comments
          .map(c => {
            const shortAuthor = formatPlayerShortName(c.authorName || 'Member');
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
        '<input type="text" class="input drill-comment-input" data-scope="' + escapeHtml(scopeKey) + '" data-item-idx="' + itemIdx + '" placeholder="Ask a question or post a coaching note on this drill...">' +
        '<button type="button" class="btn btn-primary btn-sm drill-comment-post-btn" data-scope="' + escapeHtml(scopeKey) + '" data-item-idx="' + itemIdx + '">Post</button>' +
      '</div>'
    : '';

  return (
    '<details class="drill-comments-panel no-clean-preview" data-comment-scope="' +
    escapeHtml(scopeKey) +
    '"' +
    (isOpen ? ' open' : '') +
    '>' +
      '<summary class="drill-comments-summary">' +
        '<span>&#128172; Questions &amp; Notes</span>' +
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
    nextComment: DrillComment,
    opts: { isNewQuestion: boolean; scopeKey: string }
  ) => {
    openCommentScopeKeys.add(opts.scopeKey);
    const nowTs = Date.now();
    targetItem.comments = mergeDrillCommentArrays(targetItem.comments, [nextComment]);
    const matchedDrill = findMatchingDrillInLibrary(ctx.drillLibrary, targetItem);
    if (matchedDrill) {
      matchedDrill.comments = mergeDrillCommentArrays(matchedDrill.comments, [nextComment]);
      matchedDrill.customEdited = true;
      matchedDrill.updatedAt = nowTs;
    }
    if (Array.isArray(ctx.drillLibrary) && ctx.drillLibrary.length > 0) {
      try {
        localStorage.setItem('afc_drills_shared', JSON.stringify(ctx.drillLibrary));
      } catch {
        /* ignore */
      }
    }

    if (typeof ctx.getClubEngagement === 'function' && typeof ctx.setClubEngagement === 'function') {
      let store = ctx.getClubEngagement();
      const keySet = new Set([normalizeDrillCommentKey(targetItem), normalizeDrillCommentKey(matchedDrill)].filter(Boolean));
      keySet.forEach(k => {
        store = upsertDrillCommentInStore(store, k, nextComment);
      });
      ctx.setClubEngagement(store);
    }

    if (opts.isNewQuestion && typeof ctx.publishActivityNotification === 'function') {
      const snippet = String(nextComment.text || '').trim().slice(0, 72);
      ctx.publishActivityNotification({
        kind: 'drill_comment_added',
        teamName: ctx.getActiveTeamName() || '',
        entityId: String((matchedDrill && matchedDrill.id) || targetItem.id || targetItem.title || ''),
        entityType: 'drill',
        title: (targetItem.title || 'Drill') + ' — ' + formatPlayerShortName(nextComment.authorName) + ': "' + snippet + '"',
        eventDate: getLocalTodayIso(),
        targetRoles: ['Club Admin', 'Head Coach']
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
        ctx.showToast('Write a question or note first.');
        return;
      }
      const u = ctx.getCurrentUser();
      const rawName = String((u && u.displayName) || (u && u.email ? String(u.email).split('@')[0] : 'Member')).trim();
      const comment: DrillComment = {
        id: 'dc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        authorName: formatPlayerShortName(rawName),
        authorEmail: String((u && u.email) || '').trim().toLowerCase(),
        authorRole: ctx.getCurrentUserRole() || 'Member',
        text,
        addressed: false,
        createdAt: Date.now()
      };
      persistCommentMutation(targetItem, comment, { isNewQuestion: true, scopeKey: scope });
      ctx.showToast('Posted question/note on "' + (targetItem.title || 'Drill') + '".');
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
        const existing = getMergedCommentsForDrillItem(targetItem, ctx.drillLibrary, eng).find(c => c.id === cId);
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
        persistCommentMutation(targetItem, updated, { isNewQuestion: false, scopeKey: scope });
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
        const existing = getMergedCommentsForDrillItem(targetItem, ctx.drillLibrary, eng).find(c => c.id === cId);
        if (!existing) return;
        const u = ctx.getCurrentUser();
        const rawAuthor = String((u && u.displayName) || (u && u.email ? String(u.email).split('@')[0] : 'Coach')).trim();
        const nextAddressed = !existing.addressed;
        const updated: DrillComment = Object.assign({}, existing, {
          addressed: nextAddressed,
          addressedBy: formatPlayerShortName(rawAuthor),
          addressedAt: Date.now()
        });
        persistCommentMutation(targetItem, updated, { isNewQuestion: false, scopeKey: scope });
        ctx.showToast(nextAddressed ? 'Comment marked addressed.' : 'Comment reopened.');
      };
    });
  }
}
