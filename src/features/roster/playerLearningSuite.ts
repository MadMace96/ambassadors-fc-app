import type { PlayerRecord, SessionPart, SessionRecord } from '../../shared/contracts.ts';
import { getDrillVideoMeta, resolveDrillMediaCandidates } from '../../shared/utils/media.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import {
  renderProfileProgressAndGoalsSection,
  resetProfileProgressSelection,
  resolveMatchedRosterPlayer
} from './profileProgressView.ts';
import { getDrillMediaDriveIndex } from '../../core/drillMediaResolver.ts';
import { hasDriveAccessToken, hydrateDriveImagesInContainer } from '../../core/driveOAuthClient.ts';
import type { ClubEngagementStore } from '../../core/engagementTracking.ts';
import { bindDrillCommentsHandlers, renderDrillCommentsPanelHtml } from '../drills/commentsPanel.ts';
import {
  hydrateVimeoThumbCards,
  renderDrillExtraLinksHtml,
  renderDrillVariationChipsHtml,
  renderDrillVideoThumbHtml
} from '../drills/curriculumAnalytics.ts';
import {
  mountRichTextTextarea,
  renderBulletListHtml,
  renderRichTextDisplayHtml,
  richTextToPlainText,
  sanitizeRichTextHtml
} from '../session-builder/bulletEditor.ts';
import {
  buildDefaultScrimmageSlots,
  getScrimmagePinnyPalette,
  getScrimmagePoolPlayers,
  renderScrimmageSidePitchHtml
} from '../session-builder/scrimmageHelpers.ts';
import { getActiveRosterGoalsSummary } from '../session-builder/teamTalkPanel.ts';

export interface PlayerLearningSuiteContext {
  currentUser: { email?: string; displayName?: string } | null;
  currentUserRole: string;
  activeTeamName: string;
  userTeams: string[];
  savedSessions: SessionRecord[];
  rosterPlayers: PlayerRecord[];
  clubEngagement?: ClubEngagementStore | null;
  drillLibrary?: Array<Record<string, any>>;
  getClubEngagement?: () => ClubEngagementStore;
  setClubEngagement?: (next: ClubEngagementStore) => void;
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
  getCurrentEditingSessionId: () => string | null;
  onSelectTeam: (teamName: string) => void;
  onSelectSession: (sess: SessionRecord) => void;
  isSessionReviewed: (sessId: string | null) => boolean;
  getSessionReviewSummary: (sessId: string | null) => { totalCount: number; playerCount: number };
  onToggleSessionReview: (sessId: string) => void;
  openDrillVideoInModal: (part: Record<string, any>, opts?: Record<string, any>) => void;
  openEnlargedDiagramModal: (part: Record<string, any>) => void;
  onSubmitPlayerReflection: (params: {
    player: PlayerRecord | null;
    session: SessionRecord | null;
    confidence: number;
    note: string;
  }) => Promise<void> | void;
  onOpenRoleGuide?: () => void;
  onEditOwnProfile?: (player: PlayerRecord | null, initialTab?: string, focusFieldId?: string) => void;
  candidatePlayerNames?: string[];
  personalGoals?: Array<{ id?: string; text: string; achieved?: boolean }>;
  onUpdateOwnGoals?: (params: {
    player: PlayerRecord | null;
    goals: Array<{ id?: string; text: string; achieved?: boolean }>;
    notifySummary: string | null;
  }) => void;
  onConnectGoogleDrive?: () => Promise<void>;
  showToast: (msg: string) => void;
}

let selectedSuiteSessionId: string | null = null;
let selectedConfidenceRating = 4;

export { renderProfileProgressAndGoalsSection };

export function closePlayerLearningSuiteModal(): void {
  document.getElementById('playerLearningSuiteModal')?.classList.remove('open');
  const mb = document.getElementById('plsModalBody'); if (mb) mb.innerHTML = '';
}

function pickDefaultSession(sessions: SessionRecord[], preferredId: string | null): SessionRecord | null {
  if (!Array.isArray(sessions) || sessions.length === 0) return null;
  if (preferredId) {
    const hit = sessions.find(s => s && s.id === preferredId);
    if (hit) return hit;
  }
  const sorted = [...sessions].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const withParts = sorted.filter(s => Array.isArray(s.parts) && s.parts.length > 0);
  return withParts[0] || sorted[0] || null;
}

function renderScrimmageReadOnlyForPlayerHtml(
  part: SessionPart & Record<string, any>,
  pIdx: number,
  rosterPlayers: PlayerRecord[] = []
): string {
  const poolPlayers = getScrimmagePoolPlayers(part, rosterPlayers);
  const navyPalette = getScrimmagePinnyPalette(part.scrimmageNavyColor, 'navy');
  const whitePalette = getScrimmagePinnyPalette(part.scrimmageWhiteColor, 'white');
  const navyList: string[] = Array.isArray(part.scrimmageNavy) ? part.scrimmageNavy : [];
  const whiteList: string[] = Array.isArray(part.scrimmageWhite) ? part.scrimmageWhite : [];
  const navyForm = part.scrimmageNavyFormation || '4-4-2 Flat';
  const whiteForm = part.scrimmageWhiteFormation || '4-4-2 Diamond';
  const rawNavySlots =
    Array.isArray(part.scrimmageNavySlots) && part.scrimmageNavySlots.length > 0
      ? part.scrimmageNavySlots
      : buildDefaultScrimmageSlots(navyForm, 'navy', navyList, part, rosterPlayers);
  const rawWhiteSlots =
    Array.isArray(part.scrimmageWhiteSlots) && part.scrimmageWhiteSlots.length > 0
      ? part.scrimmageWhiteSlots
      : buildDefaultScrimmageSlots(whiteForm, 'white', whiteList, part, rosterPlayers);
  const displayNavySlots = rawNavySlots.some(s => s?.playerName?.trim())
    ? rawNavySlots.filter(s => Boolean(s?.playerName?.trim()))
    : rawNavySlots;
  const displayWhiteSlots = rawWhiteSlots.some(s => s?.playerName?.trim())
    ? rawWhiteSlots.filter(s => Boolean(s?.playerName?.trim()))
    : rawWhiteSlots;
  const extraLinksHtml = renderDrillExtraLinksHtml(part.extraLinks || '');
  const cpHtml = part.coachingPoints
    ? '<div class="readonly-bullet-box cp-accent"><div style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:4px;">Coaching Points</div>' +
      renderBulletListHtml(part.coachingPoints) +
      '</div>'
    : '';
  const notesHtml = part.notes
    ? '<div class="readonly-bullet-box"><div style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#475569;margin-bottom:4px;">Setup &amp; Rules</div>' +
      renderBulletListHtml(part.notes) +
      '</div>'
    : '';

  return (
    '<div class="scrimmage-builder-panel is-tabbed-scrimmage pls-readonly-scrimmage" style="padding:0;gap:10px;">' +
      '<div class="scrimmage-mobile-focus-bar" role="group" aria-label="Team field switcher">' +
        '<button type="button" class="scrimmage-focus-btn pls-scrim-focus-btn active" data-pidx="' + pIdx + '" data-scrim-focus="navy">' + escapeHtml(navyPalette.shortLabel) + ' (' + navyList.length + ')</button>' +
        '<button type="button" class="scrimmage-focus-btn pls-scrim-focus-btn" data-pidx="' + pIdx + '" data-scrim-focus="white">' + escapeHtml(whitePalette.shortLabel) + ' (' + whiteList.length + ')</button>' +
      '</div>' +
      '<div class="scrimmage-fields-stage focus-navy" data-pls-scrim-stage="' + pIdx + '">' +
        '<div class="scrimmage-side-box scrimmage-side-navy" style="border-top:3px solid ' + escapeHtml(navyPalette.accentColor) + ';">' +
          '<div class="scrimmage-side-header-slim">' +
            '<span class="scrimmage-side-title">' + escapeHtml(navyPalette.label) + '</span>' +
            '<span class="scrimmage-side-meta">' + escapeHtml(navyForm) + ' &middot; ' + navyList.length + '</span>' +
          '</div>' +
          renderScrimmageSidePitchHtml(pIdx, 'navy', navyForm, displayNavySlots, poolPlayers, true, navyPalette.key) +
        '</div>' +
        '<div class="scrimmage-side-box scrimmage-side-white" style="border-top:3px solid ' + escapeHtml(whitePalette.accentColor) + ';">' +
          '<div class="scrimmage-side-header-slim">' +
            '<span class="scrimmage-side-title">' + escapeHtml(whitePalette.label) + '</span>' +
            '<span class="scrimmage-side-meta">' + escapeHtml(whiteForm) + ' &middot; ' + whiteList.length + '</span>' +
          '</div>' +
          renderScrimmageSidePitchHtml(pIdx, 'white', whiteForm, displayWhiteSlots, poolPlayers, true, whitePalette.key) +
        '</div>' +
      '</div>' +
      cpHtml +
      notesHtml +
      extraLinksHtml +
    '</div>'
  );
}

function renderSessionPartsReadOnlyHtml(
  parts: Array<SessionPart & Record<string, any>>,
  ctx?: PlayerLearningSuiteContext,
  sessionId?: string | null
): string {
  if (!Array.isArray(parts) || parts.length === 0) {
    return (
      '<div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;padding:18px;text-align:center;font-size:0.82rem;color:#64748b;">' +
        'No activity blocks have been published for this session yet.' +
      '</div>'
    );
  }
  const roleStr = String((ctx && ctx.currentUserRole) || 'Player');
  const canMod = roleStr === 'Club Admin' || roleStr === 'Head Coach' || roleStr === 'Assistant Coach';
  const sessionScopeTag = String(sessionId || 'session').trim() || 'session';
  return parts
    .map((part, pIdx) => {
      const pType = String(part.type || 'activity');
      const isTeamTalk = pType.toLowerCase() === 'team_talk' || pType.toLowerCase() === 'devotional' || /team\s*talk|devotional/i.test(String(part.title || ''));
      const isScrimmage = pType.toLowerCase() === 'scrimmage' || /scrimmage/i.test(String(part.title || ''));
      const vidMeta = getDrillVideoMeta(part);
      const gifRes = resolveDrillMediaCandidates({
        gifUrl: part.gifUrl,
        driveFileId: part.driveFileId,
        driveFileName: part.driveFileName,
        title: part.title
      });
      const resolvedGif = gifRes.candidates[0] || '';
      const hasGif = Boolean(resolvedGif);
      const thumbHtml = !isTeamTalk ? renderDrillVideoThumbHtml(part, '', false) : '';
      const variationsHtml = !isTeamTalk ? renderDrillVariationChipsHtml(part, 'pls-play-var-btn', 'data-pidx', pIdx) : '';
      const extraLinksHtml = !isTeamTalk ? renderDrillExtraLinksHtml(part.extraLinks || '') : '';
      const badgeLabel = isTeamTalk ? 'Team Talk' : pType.charAt(0).toUpperCase() + pType.slice(1);
      const commentsHtml =
        !isTeamTalk && !isScrimmage
          ? renderDrillCommentsPanelHtml({
              scopeKey: 'pls:' + sessionScopeTag + ':' + (part.id || pIdx),
              sessionId,
              itemIdx: pIdx,
              item: part,
              clubEngagement: typeof ctx?.getClubEngagement === 'function' ? ctx.getClubEngagement() : (ctx?.clubEngagement || null),
              canModerate: canMod,
              canPost: Boolean(ctx?.currentUser) && roleStr === 'Player'
            })
          : '';

      return (
        '<div class="pls-part-card" data-pls-part-idx="' + pIdx + '">' +
          '<div class="pls-part-header">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<span class="badge badge-navy">' + escapeHtml(badgeLabel) + '</span>' +
              '<strong style="font-size:0.95rem;color:#0A2647;">' + escapeHtml(part.title || 'Training Activity') + '</strong>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<span class="part-dur-readonly">' + Math.max(1, Number(part.duration || 15)) + ' min</span>' +
              (vidMeta
                ? '<button type="button" class="btn btn-primary btn-sm pls-play-video-btn" data-pidx="' + pIdx + '">&#9654; Watch Film</button>'
                : '') +
              (hasGif
                ? '<button type="button" class="btn btn-outline btn-sm pls-open-diagram-btn" data-pidx="' + pIdx + '">Enlarge Diagram</button>'
                : '') +
            '</div>' +
          '</div>' +
          '<div class="pls-part-body">' +
            (isTeamTalk
              ? '<div class="readonly-bullet-box cp-accent">' + renderBulletListHtml(part.coachingPoints || part.notes || 'Team talk & principles focus.') + '</div>'
              : isScrimmage
                ? renderScrimmageReadOnlyForPlayerHtml(part, pIdx, ctx?.rosterPlayers || [])
                : '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;">' +
                  (hasGif
                    ? '<div class="pls-media-thumb pls-open-diagram-btn" data-pidx="' + pIdx + '" style="flex:0 0 210px;max-width:100%;cursor:pointer;" title="Click to enlarge diagram">' +
                        '<img src="' + escapeHtml(resolvedGif) + '" decoding="async" referrerpolicy="no-referrer" data-raw-path="' + escapeHtml(part.gifUrl || '') + '" data-drive-id="' + escapeHtml(gifRes.driveFileId || part.driveFileId || '') + '" data-drive-name="' + escapeHtml(part.driveFileName || '') + '" data-drill-title="' + escapeHtml(part.title || '') + '" data-fallback-step="0" onerror="handleDrillGifError(this, this.getAttribute(\'data-raw-path\'))" alt="' + escapeHtml(part.title || 'Diagram') + '" style="width:100%;border-radius:9px;border:1px solid #cbd5e1;display:block;object-fit:cover;max-height:150px;" loading="lazy" />' +
                      '</div>'
                    : '') +
                  (thumbHtml
                    ? '<div class="pls-media-thumb pls-play-video-btn" data-pidx="' + pIdx + '" style="flex:0 0 210px;max-width:100%;cursor:pointer;" title="Click to watch video">' +
                        thumbHtml +
                      '</div>'
                    : '') +
                  '<div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:8px;">' +
                    (part.coachingPoints
                      ? '<div class="readonly-bullet-box cp-accent"><div style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:4px;">Coaching Points</div>' +
                        renderBulletListHtml(part.coachingPoints) +
                        '</div>'
                      : '') +
                    (part.notes
                      ? '<div class="readonly-bullet-box"><div style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#475569;margin-bottom:4px;">Setup &amp; Focus</div>' +
                        renderBulletListHtml(part.notes) +
                        '</div>'
                      : '') +
                    variationsHtml +
                    extraLinksHtml +
                  '</div>' +
                '</div>' +
                commentsHtml) +
          '</div>' +
        '</div>'
      );
    })
    .join('');
}

export function renderPlayerLearningSuiteModal(ctx: PlayerLearningSuiteContext): void {
  const titleEl = document.getElementById('plsModalTitle');
  const subtitleEl = document.getElementById('plsModalSubtitle');
  const teamSelectEl = document.getElementById('plsTeamSelect') as HTMLSelectElement | null;
  const guideBtn = document.getElementById('openRoleIntroFromPlsBtn');
  const bodyEl = document.getElementById('plsModalBody');
  if (!bodyEl || !document.getElementById('playerLearningSuiteModal')) return;

  const isPlayerView = ctx.currentUserRole === 'Player';
  if (guideBtn) guideBtn.style.display = isPlayerView ? 'inline-flex' : 'none';

  const teams = Array.isArray(ctx.userTeams) && ctx.userTeams.length ? ctx.userTeams : ctx.activeTeamName ? [ctx.activeTeamName] : [];
  if (teamSelectEl) {
    teamSelectEl.style.display = teams.length > 1 ? 'inline-block' : 'none';
    teamSelectEl.innerHTML = teams.map(t => '<option value="' + escapeHtml(t) + '"' + (t === ctx.activeTeamName ? ' selected' : '') + '>' + escapeHtml(t) + '</option>').join('');
    teamSelectEl.onchange = () => {
      if (teamSelectEl.value && teamSelectEl.value !== ctx.activeTeamName) {
        selectedSuiteSessionId = null; resetProfileProgressSelection(); ctx.onSelectTeam(teamSelectEl.value);
      }
    };
  }

  const sessions = [...(Array.isArray(ctx.savedSessions) ? ctx.savedSessions : [])].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  const currentSession = pickDefaultSession(sessions, selectedSuiteSessionId || ctx.getCurrentEditingSessionId());
  if (currentSession) selectedSuiteSessionId = currentSession.id;

  const matchedPlayer = resolveMatchedRosterPlayer(
    ctx.rosterPlayers,
    ctx.currentUser,
    '',
    ctx.currentUserRole,
    ctx.candidatePlayerNames
  );

  if (titleEl) {
    titleEl.textContent = currentSession ? currentSession.title || 'Training Session Plan' : 'Session Plan & Reflections';
  }
  if (subtitleEl) {
    subtitleEl.textContent =
      (ctx.activeTeamName || 'Ambassadors FC') +
      (currentSession
        ? ' • ' + (currentSession.date || 'Scheduled') + (currentSession.time ? ' at ' + currentSession.time : '')
        : '');
  }

  const goalsList = getActiveRosterGoalsSummary(ctx.rosterPlayers);
  const sessId = currentSession ? currentSession.id : null;
  const isReviewed = Boolean(sessId && ctx.isSessionReviewed(sessId));
  const revSum = ctx.getSessionReviewSummary(sessId);
  const parts: Array<SessionPart & Record<string, any>> =
    currentSession && Array.isArray(currentSession.parts) ? (currentSession.parts as any[]) : [];

  const allReflections = Array.isArray(ctx.clubEngagement?.playerReflections?.[ctx.activeTeamName || ''])
    ? (ctx.clubEngagement!.playerReflections[ctx.activeTeamName || ''] as Array<Record<string, any>>)
    : [];
  const relevantReflections = allReflections
    .filter(r => !sessId || !r.sessionId || r.sessionId === sessId)
    .slice(0, isPlayerView ? 6 : 15);

  const reflectionsListHtml =
    relevantReflections.length > 0
      ? relevantReflections
          .map(
            r =>
              '<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:7px 10px;font-size:0.76rem;">' +
                '<div style="display:flex;justify-content:space-between;gap:6px;color:#64748b;font-weight:700;font-size:0.69rem;margin-bottom:2px;">' +
                  '<span>' + escapeHtml(formatPlayerShortName(r.playerName || 'Player')) + (r.confidence ? ' • Confidence ' + r.confidence + '/5' : '') + '</span>' +
                  '<span>' + escapeHtml(r.sessionTitle || '') + '</span>' +
                '</div>' +
                '<div style="color:#0f172a;">' + renderRichTextDisplayHtml(r.note || '') + '</div>' +
              '</div>'
          )
          .join('')
      : '<div style="font-size:0.78rem;color:#64748b;">No player reflections submitted for this session yet.</div>';

  bodyEl.innerHTML =
    '<div style="display:flex;flex-direction:column;gap:14px;">' +
      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:11px;padding:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">' +
        '<div style="flex:1;min-width:220px;">' +
          '<label class="label" for="plsSessionSelect" style="margin-bottom:3px;">Training Session</label>' +
          '<select id="plsSessionSelect" class="select">' +
            (sessions.length === 0
              ? '<option value="">No sessions posted yet</option>'
              : sessions
                  .map(
                    s =>
                      '<option value="' +
                      escapeHtml(s.id) +
                      '"' +
                      (currentSession && s.id === currentSession.id ? ' selected' : '') +
                      '>' +
                      escapeHtml((s.date || 'TBD') + ' • ' + (s.title || 'Training Session')) +
                      '</option>'
                  )
                  .join('')) +
          '</select>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          (revSum.playerCount > 0 || !isPlayerView
            ? '<span class="badge badge-navy">' + revSum.playerCount + ' player' + (revSum.playerCount === 1 ? '' : 's') + ' reviewed</span>'
            : '') +
          (isPlayerView && sessId
            ? '<button type="button" id="plsToggleReviewBtn" class="btn btn-sm ' +
              (isReviewed ? 'btn-emerald' : 'btn-outline') +
              '">' +
              (isReviewed ? '&#10003; Session Reviewed' : '&#10003; Mark Session Reviewed') +
              '</button>'
            : '') +
        '</div>' +
      '</div>' +

      (goalsList.length > 0
        ? '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px 12px;">' +
            '<div style="font-size:0.7rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:6px;">Active Squad Goals &amp; Focus Areas</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
              goalsList
                .slice(0, 10)
                .map(g => '<span class="tag-chip" style="font-weight:700;">' + escapeHtml(g.text) + '</span>')
                .join('') +
            '</div>' +
          '</div>'
        : '') +

      (currentSession && (currentSession as any).sessionCoachingPoints
        ? '<div class="readonly-bullet-box cp-accent" style="padding:12px;">' +
            '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:4px;">Session Theme &amp; Coach Notes</div>' +
            renderBulletListHtml(String((currentSession as any).sessionCoachingPoints || '')) +
          '</div>'
        : '') +

      (getDrillMediaDriveIndex().accessState === 'private' && !hasDriveAccessToken() && typeof ctx.onConnectGoogleDrive === 'function' && parts.some(p => p && !(/team\s*talk|devotional/i.test(String(p.title || ''))))
        ? '<div id="plsDriveAuthBanner" style="background:#eff6ff;border:1px solid #93c5fd;border-radius:10px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:0.78rem;color:#1e3a8a;">' +
            '<span>Some drill diagrams are in Google Drive — connect your Google account to view them.</span>' +
            '<button type="button" id="plsConnectDriveBtn" class="btn btn-primary btn-sm" style="white-space:nowrap;">Connect Google Drive</button>' +
          '</div>'
        : '') +

      '<div id="plsPartsListContainer" style="display:flex;flex-direction:column;gap:10px;">' +
        renderSessionPartsReadOnlyHtml(parts, ctx, sessId) +
      '</div>' +

      (isPlayerView
        ? '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px;">' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
              '<div>' +
                '<strong style="font-size:0.9rem;color:#0A2647;">Player Self-Reflection &amp; Check-In</strong>' +
                '<div style="font-size:0.74rem;color:#64748b;">Share a quick note with your coach — synced straight into your 360&#176; Feedback Log.</div>' +
              '</div>' +
              (matchedPlayer ? '<span class="badge badge-navy">' + escapeHtml(formatPlayerShortName(matchedPlayer.name)) + '</span>' : '') +
            '</div>' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:8px;">' +
              '<span style="font-size:0.74rem;font-weight:800;color:#334155;">Confidence Today:</span>' +
              [1, 2, 3, 4, 5]
                .map(
                  lvl =>
                    '<button type="button" class="btn btn-sm pls-conf-btn ' +
                    (selectedConfidenceRating === lvl ? 'btn-primary' : 'btn-outline') +
                    '" data-conf="' +
                    lvl +
                    '" style="padding:3px 10px;">' +
                    lvl +
                    '/5</button>'
                )
                .join('') +
            '</div>' +
            '<textarea id="plsReflectionNoteInput" class="textarea" rows="3" placeholder="What went well today? What one thing will you focus on next training or match?"></textarea>' +
            '<div style="display:flex;justify-content:flex-end;margin-top:8px;">' +
              '<button type="button" id="plsSubmitReflectionBtn" class="btn btn-emerald btn-sm">&#10003; Submit Reflection to Coach</button>' +
            '</div>' +
            (relevantReflections.length > 0
              ? '<div style="margin-top:12px;border-top:1px solid #e2e8f0;padding-top:10px;display:flex;flex-direction:column;gap:6px;">' +
                  '<div style="font-size:0.7rem;font-weight:900;text-transform:uppercase;color:#475569;">Recent Team Reflections</div>' +
                  reflectionsListHtml +
                '</div>'
              : '') +
          '</div>'
        : '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px;">' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
              '<strong style="font-size:0.9rem;color:#0A2647;">Player Reflections &amp; Check-Ins (' + relevantReflections.length + ')</strong>' +
              '<span style="font-size:0.74rem;color:#64748b;">Post-session check-ins submitted by players</span>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;gap:6px;">' + reflectionsListHtml + '</div>' +
          '</div>') +
    '</div>';

  if (isPlayerView) mountRichTextTextarea('plsReflectionNoteInput', { minHeight: 74, compact: true });
  const partsContainer = document.getElementById('plsPartsListContainer');
  if (partsContainer) {
    hydrateVimeoThumbCards(partsContainer);
    void hydrateDriveImagesInContainer(partsContainer);
    const pRole = String(ctx.currentUserRole || 'Player');
    bindDrillCommentsHandlers(partsContainer, {
      sessionId: sessId,
      items: parts,
      savedSessions: ctx.savedSessions,
      getClubEngagement: ctx.getClubEngagement,
      setClubEngagement: ctx.setClubEngagement,
      getCurrentUser: () => ctx.currentUser,
      getCurrentUserRole: () => pRole,
      getActiveTeamName: () => ctx.activeTeamName || '',
      canModerate: pRole === 'Club Admin' || pRole === 'Head Coach' || pRole === 'Assistant Coach',
      persistCurrentTeamState: ctx.persistCurrentTeamState,
      publishActivityNotification: ctx.publishActivityNotification,
      onAfterChange: () => renderPlayerLearningSuiteModal(ctx),
      showToast: ctx.showToast
    });
    partsContainer.querySelectorAll('.pls-scrim-focus-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const pIdx = btn.getAttribute('data-pidx') || '0';
        const focus = btn.getAttribute('data-scrim-focus') === 'white' ? 'white' : 'navy';
        const stage = partsContainer.querySelector('.scrimmage-fields-stage[data-pls-scrim-stage="' + pIdx + '"]');
        if (stage) {
          stage.classList.remove('focus-navy', 'focus-white');
          stage.classList.add('focus-' + focus);
        }
        partsContainer.querySelectorAll('.pls-scrim-focus-btn[data-pidx="' + pIdx + '"]').forEach(other => {
          other.classList.toggle('active', other.getAttribute('data-scrim-focus') === focus);
        });
      };
    });
  }

  const sessSelect = document.getElementById('plsSessionSelect') as HTMLSelectElement | null;
  if (sessSelect) {
    sessSelect.onchange = () => {
      const picked = sessions.find(s => s && s.id === sessSelect.value);
      if (picked) {
        selectedSuiteSessionId = picked.id;
        ctx.onSelectSession(picked);
        renderPlayerLearningSuiteModal(ctx);
      }
    };
  }

  const toggleRevBtn = document.getElementById('plsToggleReviewBtn');
  if (toggleRevBtn && sessId) {
    toggleRevBtn.onclick = () => {
      ctx.onToggleSessionReview(sessId);
      renderPlayerLearningSuiteModal(ctx);
    };
  }

  bodyEl.querySelectorAll('.pls-play-video-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const p = parts[parseInt(btn.getAttribute('data-pidx') || '0', 10)];
      if (p) ctx.openDrillVideoInModal(p);
    };
  });

  const plsConnectDriveBtn = document.getElementById('plsConnectDriveBtn') as HTMLButtonElement | null;
  if (plsConnectDriveBtn && typeof ctx.onConnectGoogleDrive === 'function') {
    plsConnectDriveBtn.onclick = async () => {
      const prev = plsConnectDriveBtn.textContent || 'Connect Google Drive';
      plsConnectDriveBtn.disabled = true;
      plsConnectDriveBtn.textContent = 'Connecting...';
      try {
        await ctx.onConnectGoogleDrive!();
      } finally {
        plsConnectDriveBtn.disabled = false;
        plsConnectDriveBtn.textContent = prev;
        renderPlayerLearningSuiteModal(ctx);
      }
    };
  }

  bodyEl.querySelectorAll('.pls-play-var-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const p = parts[parseInt(btn.getAttribute('data-pidx') || '0', 10)];
      const varIdx = parseInt(btn.getAttribute('data-var-idx') || '0', 10);
      if (p) ctx.openDrillVideoInModal(p, { variationIndex: varIdx });
    };
  });

  bodyEl.querySelectorAll('.pls-open-diagram-btn').forEach(node => {
    const el = node as HTMLElement;
    el.onclick = () => {
      const p = parts[parseInt(el.getAttribute('data-pidx') || '0', 10)];
      if (p) ctx.openEnlargedDiagramModal(p);
    };
  });

  bodyEl.querySelectorAll('.pls-conf-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      selectedConfidenceRating = parseInt(btn.getAttribute('data-conf') || '4', 10) || 4;
      bodyEl.querySelectorAll('.pls-conf-btn').forEach(other => {
        const val = parseInt(other.getAttribute('data-conf') || '0', 10);
        other.className = 'btn btn-sm pls-conf-btn ' + (val === selectedConfidenceRating ? 'btn-primary' : 'btn-outline');
      });
    };
  });

  const submitRefBtn = document.getElementById('plsSubmitReflectionBtn');
  const noteInput = document.getElementById('plsReflectionNoteInput') as HTMLTextAreaElement | null;
  if (submitRefBtn && noteInput) {
    submitRefBtn.onclick = async () => {
      const rawNote = noteInput.value || '';
      if (!richTextToPlainText(rawNote)) {
        ctx.showToast('Write a quick reflection note before submitting.');
        return;
      }
      const noteText = sanitizeRichTextHtml(rawNote);
      await ctx.onSubmitPlayerReflection({
        player: matchedPlayer,
        session: currentSession,
        confidence: selectedConfidenceRating,
        note: noteText
      });
      noteInput.value = '';
      renderPlayerLearningSuiteModal(ctx);
    };
  }
}

export function openPlayerLearningSuiteModal(
  ctx: PlayerLearningSuiteContext,
  initialSession?: SessionRecord | null
): void {
  const modal = document.getElementById('playerLearningSuiteModal');
  if (!modal) return;
  if (initialSession && initialSession.id) {
    selectedSuiteSessionId = initialSession.id;
  }
  renderPlayerLearningSuiteModal(ctx);
  modal.classList.add('open');

  const closeBtn = document.getElementById('closePlayerLearningSuiteBtn');
  const doneBtn = document.getElementById('donePlayerLearningSuiteBtn');
  if (closeBtn) closeBtn.onclick = closePlayerLearningSuiteModal;
  if (doneBtn) doneBtn.onclick = closePlayerLearningSuiteModal;
  if (guideBtnHandlerNeeded()) {
    const guideBtn = document.getElementById('openRoleIntroFromPlsBtn');
    if (guideBtn) {
      guideBtn.onclick = () => {
        if (typeof ctx.onOpenRoleGuide === 'function') ctx.onOpenRoleGuide();
      };
    }
  }
}

function guideBtnHandlerNeeded(): boolean {
  return Boolean(document.getElementById('openRoleIntroFromPlsBtn'));
}
