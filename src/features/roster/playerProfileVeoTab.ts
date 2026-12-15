import { EVAL_WINDOW_META, RUBRIC_MATRIX } from '../../shared/constants.ts';
import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { resolveRubricRoleFromPositions } from '../../shared/utils/evaluation.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { notifyTargetedPlayer } from '../governance/notificationFilter.ts';

export interface PlayerVeoTabDeps {
  player: Record<string, any>;
  currentUser: Record<string, any> | null;
  activeTeamName?: string;
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  isReadOnlyForPlayer?: boolean;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  refreshModalHeader: () => void;
  showToast: (msg: string) => void;
}

export function populatePlayerVeoSkillSuggestions(player: Record<string, any>): void {
  const dl = document.getElementById('veoSubSkillSuggestions');
  const role = (player.rubricRole || resolveRubricRoleFromPositions(player.positions)) as keyof typeof RUBRIC_MATRIX;
  if (!dl) return;
  const matrix = RUBRIC_MATRIX[role] || RUBRIC_MATRIX.CM;
  const tags = new Set<string>();
  Object.values(matrix).forEach(grp => {
    Object.values(grp).forEach(txt => {
      String(txt || '')
        .split(/[,/]/)
        .map(s => s.trim())
        .filter(Boolean)
        .forEach(t => tags.add(t));
    });
  });
  dl.innerHTML = Array.from(tags)
    .map(t => '<option value="' + escapeHtml(t) + '">')
    .join('');
}

export function bindAndRenderPlayerVeoClipsTab(deps: PlayerVeoTabDeps): () => void {
  const {
    player,
    currentUser,
    activeTeamName = '',
    userAccessRegistry,
    publishActivityNotification,
    isReadOnlyForPlayer = false,
    persistCurrentTeamState,
    refreshModalHeader,
    showToast
  } = deps;

  const renderPlayerVeoClips = () => {
    const listContainer = document.getElementById('playerVeoClipsList');
    if (!listContainer) return;
    const catFilter = ((document.getElementById('veoFilterCategorySelect') as HTMLSelectElement | null) || {}).value || 'ALL';
    const typeFilter = ((document.getElementById('veoFilterTypeSelect') as HTMLSelectElement | null) || {}).value || 'ALL';
    const winFilter = ((document.getElementById('veoFilterWindowSelect') as HTMLSelectElement | null) || {}).value || 'ALL';

    const allClips: Array<Record<string, any>> = Array.isArray(player.veoClips) ? player.veoClips : [];
    const filtered = allClips.filter(c => {
      if (catFilter !== 'ALL' && c.category !== catFilter) return false;
      if (typeFilter !== 'ALL' && c.clipType !== typeFilter) return false;
      if (winFilter !== 'ALL' && c.linkedWindowId !== winFilter) return false;
      return true;
    });

    if (filtered.length === 0) {
      listContainer.innerHTML =
        '<div style="font-size:0.78rem;color:#64748b;padding:16px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;">' +
        (allClips.length === 0
          ? 'No Veo film clips linked for ' + escapeHtml(player.name) + ' yet. Paste an app.veo.co highlight link above to assign visual examples.'
          : 'No Veo clips match the current filters.') +
        '</div>';
      return;
    }

    listContainer.innerHTML = filtered
      .map(c => {
        const typeClass = c.clipType === 'target_benchmark' ? 'veo-type-benchmark' : 'veo-type-baseline';
        const typeLabel = c.clipType === 'target_benchmark' ? 'Target Benchmark' : 'Current Baseline';
        const phaseLabel =
          c.phase === 'attacking' ? 'Attacking' : c.phase === 'transition' ? 'Transition' : 'Defending';
        const winMeta = c.linkedWindowId ? EVAL_WINDOW_META.find(w => w.id === c.linkedWindowId) : null;
        return (
          '<div class="veo-clip-card">' +
            '<div style="display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px;">' +
              '<div style="flex:1;min-width:190px;">' +
                '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:5px;">' +
                  '<span class="badge ' + (c.category === 'tactical' ? 'badge-navy' : 'badge-emerald') + '">' + (c.category === 'tactical' ? 'Tactical' : 'Technical') + '</span>' +
                  '<span class="badge ' + typeClass + '">' + typeLabel + '</span>' +
                  '<span class="badge" style="background:#f1f5f9;color:#334155;">' + escapeHtml(phaseLabel) + '</span>' +
                  (c.subSkillTag ? '<span class="badge" style="background:#eff6ff;color:#1e40af;">' + escapeHtml(c.subSkillTag) + '</span>' : '') +
                  (winMeta ? '<span class="badge" style="background:#f5f3ff;color:#5b21b6;">' + escapeHtml(winMeta.shortLabel) + '</span>' : '') +
                '</div>' +
                '<div style="font-size:0.88rem;font-weight:900;color:#0A2647;">' + escapeHtml(c.title) + '</div>' +
                '<div style="font-size:0.72rem;color:#64748b;margin-top:2px;">' +
                  (c.matchDate ? escapeHtml(c.matchDate) + ' • ' : '') +
                  'Added by ' + escapeHtml(c.addedByName || 'Coach') +
                '</div>' +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:6px;">' +
                '<a href="' + escapeHtml(c.veoUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-emerald btn-sm" style="text-decoration:none;">&#9654; Open in Veo &rarr;</a>' +
                (!isReadOnlyForPlayer
                  ? '<button type="button" class="remove-veo-clip-btn" data-clip-id="' + escapeHtml(c.id) + '" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:1rem;cursor:pointer;padding:2px 6px;" title="Remove clip">&times;</button>'
                  : '') +
              '</div>' +
            '</div>' +
            (c.coachingCue ? '<div class="veo-coaching-cue" style="background:#f8fafc;border-left:3px solid #1e4e8c;padding:6px 10px;border-radius:6px;font-size:0.78rem;color:#1e293b;"><strong>Coaching Cue:</strong> ' + escapeHtml(c.coachingCue) + '</div>' : '') +
          '</div>'
        );
      })
      .join('');

    listContainer.querySelectorAll('.remove-veo-clip-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        if (isReadOnlyForPlayer) return;
        const clipId = btn.getAttribute('data-clip-id');
        player.veoClips = (player.veoClips || []).filter((c: Record<string, any>) => c.id !== clipId);
        player.updatedAt = Date.now();
        persistCurrentTeamState({ immediate: true });
        refreshModalHeader();
        renderPlayerVeoClips();
        showToast('Removed Veo clip.');
      };
    });
  };

  const addVeoClipBtn = document.getElementById('addPlayerVeoClipBtn');
  if (addVeoClipBtn) {
    addVeoClipBtn.onclick = () => {
      if (isReadOnlyForPlayer) return;
      const titleInp = document.getElementById('veoClipTitleInput') as HTMLInputElement | null;
      const urlInp = document.getElementById('veoClipUrlInput') as HTMLInputElement | null;
      const catSel = document.getElementById('veoClipCategorySelect') as HTMLSelectElement | null;
      const phaseSel = document.getElementById('veoClipPhaseSelect') as HTMLSelectElement | null;
      const typeSel = document.getElementById('veoClipTypeSelect') as HTMLSelectElement | null;
      const winSel = document.getElementById('veoClipWindowSelect') as HTMLSelectElement | null;
      const subInp = document.getElementById('veoClipSubSkillInput') as HTMLInputElement | null;
      const dateInp = document.getElementById('veoClipMatchDateInput') as HTMLInputElement | null;
      const cueInp = document.getElementById('veoClipCueInput') as HTMLInputElement | null;

      const rawUrl = (urlInp ? urlInp.value : '').trim();
      if (!/^https:\/\/app\.veo\.co\/.+/i.test(rawUrl)) {
        showToast('Please enter a valid Veo URL starting with https://app.veo.co/');
        return;
      }
      const titleVal = (titleInp ? titleInp.value : '').trim() || 'Veo Match Clip';
      const authorName = (currentUser && (currentUser.displayName || (currentUser.email ? String(currentUser.email).split('@')[0] : ''))) || 'Coach';

      if (!Array.isArray(player.veoClips)) player.veoClips = [];
      player.veoClips.unshift({
        id: 'veo_' + Date.now(),
        title: titleVal,
        category: catSel ? catSel.value : 'technical',
        subSkillTag: (subInp ? subInp.value : '').trim(),
        phase: phaseSel ? phaseSel.value : 'defending',
        clipType: typeSel ? typeSel.value : 'current_baseline',
        veoUrl: rawUrl,
        matchDate: (dateInp ? dateInp.value : '').trim(),
        coachingCue: (cueInp ? cueInp.value : '').trim(),
        linkedWindowId: winSel && winSel.value ? winSel.value : null,
        addedByName: authorName,
        createdAt: Date.now()
      });

      if (titleInp) titleInp.value = '';
      if (urlInp) urlInp.value = '';
      if (subInp) subInp.value = '';
      if (cueInp) cueInp.value = '';

      player.updatedAt = Date.now();
      persistCurrentTeamState({ immediate: true });
      refreshModalHeader();
      renderPlayerVeoClips();
      notifyTargetedPlayer(publishActivityNotification, {
        kind: 'player_film_posted',
        entityType: 'player',
        entityId: 'veo',
        title: 'New Veo Film Added to Your Profile: ' + titleVal,
        teamName: activeTeamName,
        player,
        userAccessRegistry,
        requiredLibraryAccess: 'videos'
      });
      showToast("Saved Veo clip to " + player.name + "'s film repository!");
    };
  }

  ['veoFilterCategorySelect', 'veoFilterTypeSelect', 'veoFilterWindowSelect'].forEach(selId => {
    const el = document.getElementById(selId) as HTMLSelectElement | null;
    if (el) {
      el.value = 'ALL';
      el.onchange = renderPlayerVeoClips;
    }
  });

  renderPlayerVeoClips();
  return renderPlayerVeoClips;
}
