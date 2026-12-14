import type { PlayerRecord } from '../../shared/contracts.ts';
import { resolveLoggedInCoachName } from '../../shared/utils/text.ts';
import { openCustomConfirmModal } from '../../core/uiFeedback.ts';
import { DEFAULT_MOVABLE_PHASE_KEYS, type MovableBuilderPhaseKey } from './partsEditor.ts';
import { buildDefaultScrimmageSlots } from './scrimmageHelpers.ts';

export type SessionStructureTemplateId = 'standard' | 'groups' | 'stations' | 'playing_session';

export interface SessionStructureBlockSpec {
  type: string;
  title: string;
  duration: number;
  coachingPoints: string;
  notes: string;
  builderTabId?: string;
  builderTabLabel?: string;
}

export interface SessionStructureTemplateDef {
  id: SessionStructureTemplateId;
  label: string;
  summary: string;
  hiddenPhaseTabs: MovableBuilderPhaseKey[];
  tabOrder: string[];
  blocks: SessionStructureBlockSpec[];
}

export const SESSION_STRUCTURE_TEMPLATES: SessionStructureTemplateDef[] = [
  {
    id: 'standard',
    label: 'Standard',
    summary: '6 blocks · 100m',
    hiddenPhaseTabs: ['fitness'],
    tabOrder: ['teamtalk', 'warmup', 'technical', 'tactical', 'scrimmage', 'devotional', 'fitness'],
    blocks: [
      {
        type: 'teamtalk',
        title: 'Film Area',
        builderTabLabel: 'Film Area',
        duration: 15,
        coachingPoints: '• Communicate\n• Inspire',
        notes: 'Review film clip and session focus before stepping onto the pitch.'
      },
      {
        type: 'warmup',
        title: 'Warm-Up',
        duration: 15,
        coachingPoints: '• Dynamics\n• Aerial / Ball work',
        notes: 'Dynamic movement, aerial control, and progressive ball touches.'
      },
      {
        type: 'technical',
        title: 'Technical',
        duration: 15,
        coachingPoints: '• Minimal Player per Ball ratio\n• Fast moving; 500 touches',
        notes: 'High-tempo technical block maximizing touches per player.'
      },
      {
        type: 'tactical',
        title: 'Group',
        builderTabLabel: 'Group',
        duration: 15,
        coachingPoints: '• Build on topic in game format\n• Larger numbers',
        notes: 'Connect the training topic inside a larger-numbers game format.'
      },
      {
        type: 'scrimmage',
        title: 'Game',
        builderTabLabel: 'Game',
        duration: 30,
        coachingPoints: '• Scrimmage—see topic in game\n• Encourage intensity',
        notes: 'Live scrimmage looking for the training topic at match intensity.'
      },
      {
        type: 'devotional',
        title: 'Devotion / Cool Down',
        builderTabLabel: 'Devotion',
        duration: 10,
        coachingPoints: '• Cool Down\n• Devotion',
        notes: 'Guided cool down and end-of-session team devotion.'
      }
    ]
  },
  {
    id: 'groups',
    label: 'Groups',
    summary: '6 blocks · 100m',
    hiddenPhaseTabs: ['fitness'],
    tabOrder: ['teamtalk', 'warmup', 'technical', 'tactical', 'scrimmage', 'devotional', 'fitness'],
    blocks: [
      {
        type: 'teamtalk',
        title: 'Film Area',
        builderTabLabel: 'Film Area',
        duration: 15,
        coachingPoints: '• Communicate\n• Inspire',
        notes: 'Review film clip and outline positional group objectives.'
      },
      {
        type: 'warmup',
        title: 'Warm-Up',
        duration: 15,
        coachingPoints: '• Dynamics\n• Aerial / Ball work',
        notes: 'Dynamic movement, aerial control, and progressive ball work.'
      },
      {
        type: 'technical',
        title: 'Technical',
        duration: 5,
        coachingPoints: '• Quick, explosive drills to get heart rate up\n• High energy, lots of ball work',
        notes: 'Sharp, high-energy technical activation before splitting into groups.'
      },
      {
        type: 'tactical',
        title: 'Groups',
        builderTabLabel: 'Groups',
        duration: 25,
        coachingPoints: '• Break into groups\n• Work specifically on positional needs',
        notes: 'Split squad into positional or functional groups focused on role-specific habits.'
      },
      {
        type: 'scrimmage',
        title: 'Game',
        builderTabLabel: 'Game',
        duration: 30,
        coachingPoints: '• Scrimmage—see topic in game\n• Encourage intensity',
        notes: 'Bring groups back together in a full-intensity scrimmage.'
      },
      {
        type: 'devotional',
        title: 'Devotion / Cool Down',
        builderTabLabel: 'Devotion',
        duration: 10,
        coachingPoints: '• Cool Down\n• Devotion',
        notes: 'Guided cool down and end-of-session team devotion.'
      }
    ]
  },
  {
    id: 'stations',
    label: 'Stations',
    summary: '8 blocks · 99m',
    hiddenPhaseTabs: ['tactical', 'fitness'],
    tabOrder: ['teamtalk', 'warmup', 'technical', 'tpl_station_1', 'tpl_station_2', 'tpl_station_3', 'scrimmage', 'devotional', 'tactical', 'fitness'],
    blocks: [
      {
        type: 'teamtalk',
        title: 'Film Area',
        builderTabLabel: 'Film Area',
        duration: 15,
        coachingPoints: '• Overview\n• Inspire',
        notes: 'Session overview, station rotation plan, and inspiring opener.'
      },
      {
        type: 'warmup',
        title: 'Warm-Up',
        duration: 15,
        coachingPoints: '• Dynamics\n• Aerial / Ball work',
        notes: 'Dynamic movement, aerial control, and progressive ball work.'
      },
      {
        type: 'technical',
        title: 'Technical',
        duration: 5,
        coachingPoints: '• Fast exercise\n• High energy, lots of ball work',
        notes: 'Fast technical activation before breaking into station groups.'
      },
      {
        type: 'technical',
        title: 'Station 1',
        builderTabId: 'tpl_station_1',
        builderTabLabel: 'Station 1',
        duration: 8,
        coachingPoints: '• Break into groups\n• Players stay in groups & rotate from station to station. Coaches stay on stations',
        notes: 'Station 1 drill focus — coaches stay anchored while player groups rotate.'
      },
      {
        type: 'technical',
        title: 'Station 2',
        builderTabId: 'tpl_station_2',
        builderTabLabel: 'Station 2',
        duration: 8,
        coachingPoints: '• Rotate\n• Players stay in groups & rotate from station to station. Coaches stay on stations',
        notes: 'Station 2 drill focus — quick transitions between rotations.'
      },
      {
        type: 'technical',
        title: 'Station 3',
        builderTabId: 'tpl_station_3',
        builderTabLabel: 'Station 3',
        duration: 8,
        coachingPoints: '• Rotate\n• Players stay in groups & rotate from station to station. Coaches stay on stations',
        notes: 'Station 3 drill focus — coaches deliver crisp, repeatable cues to each group.'
      },
      {
        type: 'scrimmage',
        title: 'Game',
        builderTabLabel: 'Game',
        duration: 30,
        coachingPoints: '• Scrimmage\n• Encourage intensity',
        notes: 'Live scrimmage applying station habits at game speed.'
      },
      {
        type: 'devotional',
        title: 'Devotion / Cool Down',
        builderTabLabel: 'Devotion',
        duration: 10,
        coachingPoints: '• Cool Down\n• Devotion',
        notes: 'Guided cool down and end-of-session team devotion.'
      }
    ]
  },
  {
    id: 'playing_session',
    label: 'Playing Session',
    summary: '7 blocks · 100m',
    hiddenPhaseTabs: ['technical', 'tactical', 'fitness'],
    tabOrder: ['teamtalk', 'warmup', 'tpl_1v1', 'tpl_2v2', 'tpl_3v3', 'scrimmage', 'devotional', 'technical', 'tactical', 'fitness'],
    blocks: [
      {
        type: 'teamtalk',
        title: 'Film Area',
        builderTabLabel: 'Film Area',
        duration: 15,
        coachingPoints: '• Overview Session\n• Inspire',
        notes: 'Overview of competitive playing session rules and energy.'
      },
      {
        type: 'warmup',
        title: 'Warm-Up',
        duration: 15,
        coachingPoints: '• Dynamics\n• Aerial / Ball work',
        notes: 'Dynamic movement, aerial control, and progressive ball work.'
      },
      {
        type: 'technical',
        title: '1v1',
        builderTabId: 'tpl_1v1',
        builderTabLabel: '1v1',
        duration: 10,
        coachingPoints: '• Pair players up; one is sub\n• Winners move up & losing team down',
        notes: 'Fast competitive 1v1 ladder; pair players with 1 rotating sub.'
      },
      {
        type: 'technical',
        title: '2v2',
        builderTabId: 'tpl_2v2',
        builderTabLabel: '2v2',
        duration: 10,
        coachingPoints: '• Both players on\n• Winners move up & losing team down',
        notes: '2v2 ladder games — winners move up a pitch, losing pair moves down.'
      },
      {
        type: 'technical',
        title: '3v3',
        builderTabId: 'tpl_3v3',
        builderTabLabel: '3v3',
        duration: 15,
        coachingPoints: '• 3v3; longer games\n• Ensure ball gets in quickly',
        notes: 'Longer 3v3 games with balls staged around pitches for instant restarts.'
      },
      {
        type: 'scrimmage',
        title: 'Game',
        builderTabLabel: 'Game',
        duration: 25,
        coachingPoints: '• Scrimmage\n• Encourage intensity',
        notes: 'Full scrimmage bringing 1v1/2v2/3v3 intensity into match play.'
      },
      {
        type: 'devotional',
        title: 'Devotion / Cool Down',
        builderTabLabel: 'Devotion',
        duration: 10,
        coachingPoints: '• Cool Down\n• Devotion',
        notes: 'Guided cool down and end-of-session team devotion.'
      }
    ]
  }
];

export function getSessionStructureTemplate(templateId: SessionStructureTemplateId): SessionStructureTemplateDef {
  return SESSION_STRUCTURE_TEMPLATES.find(t => t.id === templateId) || SESSION_STRUCTURE_TEMPLATES[0];
}

export function buildSessionPartsFromStructureTemplate(
  templateId: SessionStructureTemplateId,
  rosterPlayers: PlayerRecord[] = []
): Array<Record<string, any>> {
  const def = getSessionStructureTemplate(templateId);
  const ts = Date.now();
  return def.blocks.map((block, idx) => {
    const partObj: Record<string, any> = {
      id: 'part_' + ts + '_' + idx,
      type: block.type,
      title: block.title,
      duration: block.duration,
      ...(block.builderTabId ? { builderTabId: block.builderTabId } : {}),
      ...(block.builderTabLabel ? { builderTabLabel: block.builderTabLabel } : {}),
      gifUrl: '',
      referenceLinks: '',
      teamTalkVideos: [],
      coachingPoints: block.coachingPoints,
      notes: block.notes,
      scrimmageGuests: [],
      scrimmageNavy: [],
      scrimmageWhite: [],
      scrimmageNavyFormation: '4-4-2 Flat',
      scrimmageWhiteFormation: '4-4-2 Diamond',
      scrimmageNavySlots: [],
      scrimmageWhiteSlots: []
    };
    partObj.scrimmageNavySlots = buildDefaultScrimmageSlots('4-4-2 Flat', 'navy', [], partObj, rosterPlayers);
    partObj.scrimmageWhiteSlots = buildDefaultScrimmageSlots('4-4-2 Diamond', 'white', [], partObj, rosterPlayers);
    return partObj;
  });
}

export function detectActiveStructureTemplateId(parts: Array<Record<string, any>>): SessionStructureTemplateId | null {
  if (!Array.isArray(parts) || parts.length === 0) return null;
  const sig = parts.map(p => String((p && (p.builderTabId || p.title)) || '').trim().toLowerCase()).join('|');
  for (const tpl of SESSION_STRUCTURE_TEMPLATES) {
    const tplSig = tpl.blocks.map(b => String(b.builderTabId || b.title).trim().toLowerCase()).join('|');
    if (sig === tplSig) return tpl.id;
  }
  return null;
}

function hasCustomizedSessionBlocks(parts: Array<Record<string, any>>): boolean {
  if (!Array.isArray(parts) || parts.length === 0) return false;
  if (detectActiveStructureTemplateId(parts)) {
    return parts.some(p => Boolean(p && (p.gifUrl || p.youtubeUrl || p.videoUrl || p.driveFileId)));
  }
  if (parts.length === 1 && parts[0]?.type === 'teamtalk') {
    const tt = parts[0];
    return Boolean(
      (tt.coachingPoints && String(tt.coachingPoints).trim()) ||
        (tt.notes && String(tt.notes).trim()) ||
        (Array.isArray(tt.teamTalkVideos) && tt.teamTalkVideos.length > 0)
    );
  }
  return true;
}

export interface ApplyStructureTemplateContext {
  getCurrentUser?: () => Record<string, any> | null;
  getRosterPlayers: () => PlayerRecord[];
  getCurrentSessionParts: () => Array<Record<string, any>>;
  setCurrentSessionParts: (parts: Array<Record<string, any>>) => void;
  setIsSessionReadOnlyView: (ro: boolean) => void;
  setScrimmageEditUnlocked?: (unlocked: boolean) => void;
  setHiddenBuilderPhases?: (phases: MovableBuilderPhaseKey[]) => void;
  setBuilderTabOrder?: (order: string[]) => void;
  setActiveBuilderPhaseTab?: (tab: string) => void;
  markSessionDirty: (dirty: boolean) => void;
  updateEditingSessionUI: () => void;
  renderSessionParts: () => void;
  showToast: (msg: string) => void;
}

let activeTemplateSheetEscHandler: ((e: KeyboardEvent) => void) | null = null;

export function closePreMadeTemplatesSheet(): void {
  if (activeTemplateSheetEscHandler && typeof window !== 'undefined') {
    window.removeEventListener('keydown', activeTemplateSheetEscHandler);
  }
  activeTemplateSheetEscHandler = null;
  if (typeof document === 'undefined') return;
  const backdrop = document.getElementById('preMadeTemplatesSheetBackdrop');
  if (backdrop) {
    backdrop.classList.remove('open');
    backdrop.setAttribute('aria-hidden', 'true');
  }
}

export function openPreMadeTemplatesSheet(ctx: ApplyStructureTemplateContext): void {
  if (typeof document === 'undefined' || !document.body) return;
  const activeTplId = detectActiveStructureTemplateId(ctx.getCurrentSessionParts());
  let backdrop = document.getElementById('preMadeTemplatesSheetBackdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'preMadeTemplatesSheetBackdrop';
    backdrop.className = 'templates-sheet-backdrop';
    document.body.appendChild(backdrop);
  }

  backdrop.innerHTML =
    '<div class="templates-popup-sheet" role="dialog" aria-modal="true" aria-label="Pre-Made Templates">' +
      '<div class="templates-sheet-handle" aria-hidden="true"></div>' +
      '<div class="templates-sheet-header">' +
        '<div>' +
          '<h3 class="templates-sheet-heading">Pre-Made Templates</h3>' +
          '<p class="templates-sheet-sub">Select a session structure to preload activity blocks.</p>' +
        '</div>' +
        '<button type="button" id="closePreMadeTemplatesSheetBtn" class="btn btn-outline btn-sm templates-sheet-close-btn" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="templates-sheet-options">' +
        SESSION_STRUCTURE_TEMPLATES.map(tpl => {
          const isActive = activeTplId === tpl.id;
          const previewBlocks = tpl.blocks.map(b => b.title).join(' \u2022 ');
          return (
            '<button type="button" class="templates-sheet-option-btn' + (isActive ? ' active' : '') + '" data-structure-template="' + tpl.id + '">' +
              '<div class="templates-sheet-opt-top">' +
                '<span class="templates-sheet-opt-name">' + tpl.label + '</span>' +
                '<div class="templates-sheet-opt-badges">' +
                  (isActive ? '<span class="templates-sheet-active-badge">Active</span>' : '') +
                  '<span class="templates-sheet-opt-meta">' + tpl.summary + '</span>' +
                '</div>' +
              '</div>' +
              '<div class="templates-sheet-opt-preview">' + previewBlocks + '</div>' +
            '</button>'
          );
        }).join('') +
      '</div>' +
    '</div>';

  backdrop.classList.add('open');
  backdrop.setAttribute('aria-hidden', 'false');

  backdrop.onclick = e => {
    if (e.target === backdrop) closePreMadeTemplatesSheet();
  };
  document.getElementById('closePreMadeTemplatesSheetBtn')?.addEventListener('click', closePreMadeTemplatesSheet);
  backdrop.querySelectorAll<HTMLButtonElement>('.templates-sheet-option-btn').forEach(btn => {
    btn.onclick = () => {
      const tplId = btn.getAttribute('data-structure-template') as SessionStructureTemplateId;
      closePreMadeTemplatesSheet();
      if (tplId) applySessionStructureTemplateInBuilder(tplId, ctx);
    };
  });

  if (activeTemplateSheetEscHandler && typeof window !== 'undefined') {
    window.removeEventListener('keydown', activeTemplateSheetEscHandler);
  }
  activeTemplateSheetEscHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closePreMadeTemplatesSheet();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', activeTemplateSheetEscHandler);
  }
}

export function applySessionStructureTemplateInBuilder(
  templateId: SessionStructureTemplateId,
  ctx: ApplyStructureTemplateContext
): void {
  const tpl = getSessionStructureTemplate(templateId);
  const executeApply = () => {
    ctx.setIsSessionReadOnlyView(false);
    ctx.setScrimmageEditUnlocked?.(false);
    const validMovable = new Set<string>(DEFAULT_MOVABLE_PHASE_KEYS);
    ctx.setHiddenBuilderPhases?.(tpl.hiddenPhaseTabs.filter(k => validMovable.has(k)));
    ctx.setBuilderTabOrder?.([...tpl.tabOrder]);
    ctx.setActiveBuilderPhaseTab?.('teamtalk');

    const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
    if (titleInp && (!titleInp.value.trim() || titleInp.value === 'New Training Session')) {
      titleInp.value = 'Training Session — ' + tpl.label;
    }
    const coachEl = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
    const u = typeof ctx.getCurrentUser === 'function' ? ctx.getCurrentUser() : null;
    const loggedCoach = resolveLoggedInCoachName(u);
    if (coachEl && !coachEl.value.trim() && loggedCoach) {
      coachEl.value = loggedCoach;
    }

    ctx.setCurrentSessionParts(buildSessionPartsFromStructureTemplate(tpl.id, ctx.getRosterPlayers()));
    ctx.markSessionDirty(true);
    ctx.updateEditingSessionUI();
    ctx.renderSessionParts();
    ctx.showToast('Loaded "' + tpl.label + '" template (' + tpl.summary + ').');
  };

  if (hasCustomizedSessionBlocks(ctx.getCurrentSessionParts())) {
    openCustomConfirmModal({
      title: 'Load "' + tpl.label + '" Template?',
      message:
        'This replaces your current activity blocks with the ' +
        tpl.label +
        ' session structure (' +
        tpl.summary +
        '). Session title, date, time, and attendance stay intact.',
      confirmLabel: 'Load ' + tpl.label,
      confirmBtnClass: 'btn btn-primary btn-sm',
      cancelLabel: 'Keep Current Blocks',
      onConfirm: executeApply
    });
    return;
  }

  executeApply();
}

