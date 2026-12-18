import { SCRIMMAGE_FORMATIONS, SCRIMMAGE_PINNY_PALETTES, type PinnyPaletteOption } from '../../shared/constants.ts';
import type { SessionPart } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { renderDrillExtraLinksHtml } from '../drills/curriculumAnalytics.ts';
import { mountBulletEditor, renderBulletListHtml } from './bulletEditor.ts';
import { normalizeScrimmageTitle } from './scrimmageHelpers.ts';

export type LargeFieldPortraitTab = 'fields' | 'details';

export interface LargeFieldHeaderSideInfo {
  side: 'navy' | 'white';
  palette: PinnyPaletteOption;
  count: number;
  formation: string;
  isReadOnly: boolean;
  onChangeColor: (nextColor: string) => void;
  onChangeFormation: (nextFormation: string) => void;
  onClearSide: () => void;
}

export interface LargeFieldPortraitTabsParams {
  modalBoxEl: HTMLElement | null;
  activeTab: LargeFieldPortraitTab;
  isReadOnly: boolean;
  onSelectTab: (tab: LargeFieldPortraitTab) => void;
}

export interface LargeFieldDetailsPanelParams {
  modalBodyEl: HTMLElement | null;
  part: SessionPart & Record<string, any>;
  partIdx: number;
  isReadOnly: boolean;
  onChangeMeta: (nextTitle?: string) => void;
  onChangeRichField: () => void;
}

export function ensureLargeFieldPortraitTabsBar(params: LargeFieldPortraitTabsParams): void {
  const { modalBoxEl, onSelectTab } = params;
  const activeTab: LargeFieldPortraitTab = params.activeTab === 'details' ? 'details' : 'fields';
  if (!modalBoxEl) return;
  modalBoxEl.setAttribute('data-lf-portrait-tab', activeTab);

  let barEl = document.getElementById('largeFieldPortraitTabsBar');
  if (!barEl) {
    barEl = document.createElement('div');
    barEl.id = 'largeFieldPortraitTabsBar';
    barEl.className = 'lf-portrait-tabs-bar';
    barEl.setAttribute('role', 'tablist');
    barEl.setAttribute('aria-label', 'Full-screen scrimmage views');
  }
  const headerEl = modalBoxEl.querySelector('.scrimmage-large-header') as HTMLElement | null;
  const hdrControls = headerEl?.querySelector('.scrimmage-large-header-controls') as HTMLElement | null;
  if (headerEl) {
    if (hdrControls && hdrControls.parentElement === headerEl) {
      if (barEl.parentElement !== headerEl || barEl.nextElementSibling !== hdrControls) {
        headerEl.insertBefore(barEl, hdrControls);
      }
    } else if (barEl.parentElement !== headerEl) {
      headerEl.appendChild(barEl);
    }
  } else {
    const bodyEl = document.getElementById('largeFieldModalBody');
    if (bodyEl && bodyEl.parentElement === modalBoxEl && barEl.parentElement !== modalBoxEl) {
      modalBoxEl.insertBefore(barEl, bodyEl);
    } else if (barEl.parentElement !== modalBoxEl) {
      modalBoxEl.appendChild(barEl);
    }
  }

  const tabs: Array<{ key: LargeFieldPortraitTab; label: string }> = [
    { key: 'fields', label: 'Fields' },
    { key: 'details', label: 'Notes' }
  ];

  barEl.innerHTML = tabs
    .map(t => {
      const isAct = activeTab === t.key;
      return (
        '<button type="button" role="tab" aria-selected="' + (isAct ? 'true' : 'false') + '" ' +
          'class="lf-portrait-tab-btn' + (isAct ? ' active' : '') + '" ' +
          'data-lf-portrait-tab="' + t.key + '">' +
          escapeHtml(t.label) +
        '</button>'
      );
    })
    .join('');

  barEl.querySelectorAll('.lf-portrait-tab-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const tab = btn.getAttribute('data-lf-portrait-tab') as LargeFieldPortraitTab | null;
      if (!tab) return;
      onSelectTab(tab);
    };
  });
}

export function renderLargeFieldHeaderTeamSlots(
  modalBoxEl: HTMLElement | null,
  leftSide: LargeFieldHeaderSideInfo,
  rightSide: LargeFieldHeaderSideInfo
): void {
  if (!modalBoxEl) return;
  const headerEl = modalBoxEl.querySelector('.scrimmage-large-header') as HTMLElement | null;
  if (!headerEl) return;
  const tabsBar = document.getElementById('largeFieldPortraitTabsBar');
  const hdrControls = headerEl.querySelector('.scrimmage-large-header-controls') as HTMLElement | null;

  const mountSlot = (id: string, sideCls: string, beforeEl: Element | null) => {
    let slotEl = document.getElementById(id);
    if (!slotEl) {
      slotEl = document.createElement('div');
      slotEl.id = id;
      slotEl.className = 'lf-hdr-team-slot ' + sideCls;
    }
    if (beforeEl && beforeEl.parentElement === headerEl) {
      if (slotEl.parentElement !== headerEl || slotEl.nextElementSibling !== beforeEl) {
        headerEl.insertBefore(slotEl, beforeEl);
      }
    } else if (slotEl.parentElement !== headerEl) {
      headerEl.appendChild(slotEl);
    }
    return slotEl;
  };

  const renderSlot = (slotEl: HTMLElement, info: LargeFieldHeaderSideInfo) => {
    const { side, palette, count, formation, isReadOnly } = info;
    if (isReadOnly) {
      slotEl.innerHTML =
        '<div class="lf-hdr-team-pill is-readonly" style="--lf-team-accent:' + escapeHtml(palette.accentColor) + ';">' +
          '<span class="lf-hdr-team-swatch" aria-hidden="true"></span>' +
          '<span class="lf-hdr-team-name">' + escapeHtml(palette.shortLabel) + ' (' + count + ')</span>' +
          '<span class="lf-hdr-team-sep" aria-hidden="true">&middot;</span>' +
          '<span class="lf-hdr-team-form">' + escapeHtml(formation) + '</span>' +
        '</div>';
      return;
    }
    slotEl.innerHTML =
      '<div class="lf-hdr-team-pill is-editable" style="--lf-team-accent:' + escapeHtml(palette.accentColor) + ';">' +
        '<span class="lf-hdr-team-swatch" aria-hidden="true"></span>' +
        '<select class="lf-hdr-color-select" data-side="' + side + '" aria-label="' + escapeHtml(palette.label) + ' Color">' +
          SCRIMMAGE_PINNY_PALETTES.map(c => '<option value="' + escapeHtml(c.key) + '"' + (palette.key === c.key ? ' selected' : '') + '>' + escapeHtml(c.shortLabel) + '</option>').join('') +
        '</select>' +
        '<span class="lf-hdr-team-count">(' + count + ')</span>' +
        '<select class="lf-hdr-formation-select" data-side="' + side + '" aria-label="' + escapeHtml(palette.label) + ' Formation">' +
          SCRIMMAGE_FORMATIONS.map(f => '<option value="' + escapeHtml(f) + '"' + (formation === f ? ' selected' : '') + '>' + escapeHtml(f) + '</option>').join('') +
        '</select>' +
        '<button type="button" class="lf-hdr-clear-btn" data-side="' + side + '" title="Clear ' + escapeHtml(palette.label) + ' back to bench">&times;</button>' +
      '</div>';

    const colSel = slotEl.querySelector('.lf-hdr-color-select') as HTMLSelectElement | null;
    if (colSel) colSel.onchange = () => info.onChangeColor(colSel.value);
    const formSel = slotEl.querySelector('.lf-hdr-formation-select') as HTMLSelectElement | null;
    if (formSel) formSel.onchange = () => info.onChangeFormation(formSel.value);
    const clrBtn = slotEl.querySelector('.lf-hdr-clear-btn') as HTMLButtonElement | null;
    if (clrBtn) clrBtn.onclick = () => info.onClearSide();
  };

  const leftEl = mountSlot('lfHeaderLeftTeamInfo', 'is-left-team', tabsBar || hdrControls);
  const rightEl = mountSlot('lfHeaderRightTeamInfo', 'is-right-team', hdrControls);
  renderSlot(leftEl, leftSide);
  renderSlot(rightEl, rightSide);
}

export function clearLargeFieldPortraitUi(modalBoxEl: HTMLElement | null): void {
  if (modalBoxEl) modalBoxEl.removeAttribute('data-lf-portrait-tab');
  const barEl = document.getElementById('largeFieldPortraitTabsBar');
  if (barEl) barEl.innerHTML = '';
  const leftTeamEl = document.getElementById('lfHeaderLeftTeamInfo');
  if (leftTeamEl) leftTeamEl.innerHTML = '';
  const rightTeamEl = document.getElementById('lfHeaderRightTeamInfo');
  if (rightTeamEl) rightTeamEl.innerHTML = '';
  const detailsEl = document.getElementById('largeFieldDetailsPanel');
  if (detailsEl) detailsEl.innerHTML = '';
}

export function renderLargeFieldDetailsPanel(params: LargeFieldDetailsPanelParams): void {
  const { modalBodyEl, part, partIdx, isReadOnly, onChangeMeta, onChangeRichField } = params;
  if (!modalBodyEl) return;

  let panelEl = document.getElementById('largeFieldDetailsPanel');
  if (!panelEl) {
    panelEl = document.createElement('section');
    panelEl.id = 'largeFieldDetailsPanel';
    panelEl.className = 'lf-portrait-details-panel';
    panelEl.setAttribute('aria-label', 'Scrimmage Details');
    modalBodyEl.appendChild(panelEl);
  }

  const extraLinksHtml = renderDrillExtraLinksHtml(part.extraLinks || '');

  if (isReadOnly) {
    const cpHtml = renderBulletListHtml(part.coachingPoints, { boxClass: 'readonly-bullet-box cp-accent' });
    const notesHtml = renderBulletListHtml(part.notes, { boxClass: 'readonly-bullet-box' });
    panelEl.innerHTML =
      '<div class="lf-details-card">' +
        '<div class="lf-details-readonly-header">' +
          '<span class="lf-details-readonly-title">' + escapeHtml(normalizeScrimmageTitle(part.title)) + '</span>' +
          '<span class="lf-details-readonly-dur">' + Number(part.duration || 15) + ' min</span>' +
        '</div>' +
        (cpHtml ? '<div><label class="label">Coaching Points</label>' + cpHtml + '</div>' : '') +
        (notesHtml ? '<div><label class="label">Setup &amp; Rules</label>' + notesHtml + '</div>' : '') +
        extraLinksHtml +
        (!cpHtml && !notesHtml && !extraLinksHtml
          ? '<div class="scrimmage-empty-hint">No coaching points or rules added yet.</div>'
          : '') +
      '</div>';
    return;
  }

  panelEl.innerHTML =
    '<div class="lf-details-card">' +
      '<div class="lf-details-meta-row">' +
        '<div class="lf-details-title-col">' +
          '<label class="label" for="lfDetailsTitle_' + partIdx + '">Block Title</label>' +
          '<input id="lfDetailsTitle_' + partIdx + '" type="text" class="part-title-input" value="' + escapeHtml(part.title ? normalizeScrimmageTitle(part.title) : '') + '" placeholder="Scrimmage title">' +
        '</div>' +
        '<div class="lf-details-dur-col">' +
          '<label class="label" for="lfDetailsDur_' + partIdx + '">Duration</label>' +
          '<label class="duration-pill part-duration-full">' +
            '<input id="lfDetailsDur_' + partIdx + '" type="number" class="part-dur-input" value="' + (part.duration || 15) + '" min="1" max="120">' +
            '<span>min</span>' +
          '</label>' +
        '</div>' +
      '</div>' +
      '<div>' +
        '<label class="label">Coaching Points</label>' +
        '<div id="lfDetailsCpMount_' + partIdx + '" class="lf-details-bullet-mount"></div>' +
      '</div>' +
      '<div>' +
        '<label class="label">Setup &amp; Rules</label>' +
        '<div id="lfDetailsNotesMount_' + partIdx + '" class="lf-details-bullet-mount"></div>' +
      '</div>' +
      extraLinksHtml +
    '</div>';

  const titleInput = document.getElementById('lfDetailsTitle_' + partIdx) as HTMLInputElement | null;
  const durInput = document.getElementById('lfDetailsDur_' + partIdx) as HTMLInputElement | null;
  const cpMount = document.getElementById('lfDetailsCpMount_' + partIdx);
  const notesMount = document.getElementById('lfDetailsNotesMount_' + partIdx);

  if (titleInput) {
    titleInput.oninput = () => {
      part.title = titleInput.value;
      const modalTitleEl = document.getElementById('largeFieldModalTitle');
      if (modalTitleEl) modalTitleEl.textContent = normalizeScrimmageTitle(titleInput.value);
      onChangeMeta(titleInput.value);
    };
  }
  if (durInput) {
    durInput.oninput = () => {
      const val = parseInt(durInput.value, 10);
      part.duration = Number.isFinite(val) && val > 0 ? Math.min(120, val) : 15;
      onChangeMeta();
    };
  }
  if (cpMount) {
    mountBulletEditor(cpMount, part.coachingPoints || '', {
      placeholderMain: 'Key tactical & coaching cues...',
      minHeight: 88,
      onChange: serialized => {
        part.coachingPoints = serialized;
        onChangeRichField();
      }
    });
  }
  if (notesMount) {
    mountBulletEditor(notesMount, part.notes || '', {
      placeholderMain: 'Field size, rules, scoring, neutral players...',
      minHeight: 88,
      onChange: serialized => {
        part.notes = serialized;
        onChangeRichField();
      }
    });
  }
}
