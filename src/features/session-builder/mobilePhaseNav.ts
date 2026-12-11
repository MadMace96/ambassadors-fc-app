import { escapeHtml } from '../../shared/utils/text.ts';

export interface PhaseNavEnhancementOpts {
  phaseDefs: Array<{ key: string; label: string; locked?: boolean }>;
  activePhase: string;
  presentCount: number;
  countByPhase: Record<string, number>;
  canShowPlusMenu: boolean;
  hideArrows?: boolean;
  onSelectPhase: (tabKey: string) => void;
}

export function enhanceBuilderPhaseTabsForMobile(phaseTabsEl: HTMLElement, opts: PhaseNavEnhancementOpts): void {
  phaseTabsEl.setAttribute('data-mobile-phase-style', 'dropdown');

  const activeIdx = Math.max(0, opts.phaseDefs.findIndex(d => d.key === opts.activePhase));
  const activeDef = opts.phaseDefs[activeIdx] || opts.phaseDefs[0];
  const prevDef = activeIdx > 0 ? opts.phaseDefs[activeIdx - 1] : null;
  const nextDef = activeIdx >= 0 && activeIdx < opts.phaseDefs.length - 1 ? opts.phaseDefs[activeIdx + 1] : null;

  const stepperBar = document.createElement('div');
  stepperBar.className = 'mpn-stepper-bar';

  const activeBadgeCount =
    activeDef?.key === 'attendance' ? opts.presentCount : opts.countByPhase[activeDef?.key || ''] || 0;

  stepperBar.innerHTML =
    (opts.hideArrows
      ? ''
      : '<button type="button" class="mpn-step-btn" data-mpn-step="-1"' +
        (prevDef ? '' : ' disabled') +
        ' aria-label="Previous phase">&lsaquo;</button>') +
    '<div class="mpn-dropdown-wrap">' +
      '<button type="button" class="mpn-dropdown-trigger" aria-expanded="false">' +
        '<span class="mpn-dd-title">' +
        escapeHtml(activeDef?.label || 'Phase') +
        (activeBadgeCount > 0 ? ' <span class="mpn-dd-count">' + activeBadgeCount + '</span>' : '') +
        '</span>' +
        '<span class="mpn-dd-caret">&#9662;</span>' +
      '</button>' +
      '<div class="mpn-dropdown-menu" role="menu">' +
        opts.phaseDefs
          .map(d => {
            const cnt = d.key === 'attendance' ? opts.presentCount : opts.countByPhase[d.key] || 0;
            const isCur = d.key === opts.activePhase;
            return (
              '<button type="button" class="mpn-dropdown-item' +
              (isCur ? ' active' : '') +
              '" data-mpn-pick-phase="' +
              escapeHtml(d.key) +
              '" role="menuitem">' +
                '<span>' + (isCur ? '&#10003; ' : '') + escapeHtml(d.label) + '</span>' +
                (cnt > 0 ? '<span class="mpn-dd-item-cnt">' + cnt + '</span>' : '') +
              '</button>'
            );
          })
          .join('') +
      '</div>' +
    '</div>' +
    (opts.hideArrows
      ? ''
      : '<button type="button" class="mpn-step-btn" data-mpn-step="1"' +
        (nextDef ? '' : ' disabled') +
        ' aria-label="Next phase">&rsaquo;</button>') +
    (opts.canShowPlusMenu
      ? '<button type="button" class="mpn-step-btn mpn-step-plus" aria-label="Add Phase Block" title="Add activity block">+</button>'
      : '');

  phaseTabsEl.querySelectorAll(':scope > .mpn-stepper-bar').forEach(el => el.remove());
  phaseTabsEl.prepend(stepperBar);

  stepperBar.querySelectorAll<HTMLButtonElement>('[data-mpn-step]').forEach(btn => {
    btn.onclick = () => {
      const dir = parseInt(btn.getAttribute('data-mpn-step') || '0', 10);
      const target = dir < 0 ? prevDef : nextDef;
      if (target) opts.onSelectPhase(target.key);
    };
  });

  const ddTrigger = stepperBar.querySelector('.mpn-dropdown-trigger') as HTMLButtonElement | null;
  const ddMenu = stepperBar.querySelector('.mpn-dropdown-menu') as HTMLElement | null;
  if (ddTrigger && ddMenu) {
    if (!(window as any).__mpnOutsideClickBound) {
      (window as any).__mpnOutsideClickBound = true;
      document.addEventListener('click', e => {
        const target = e.target as HTMLElement | null;
        if (target?.closest?.('.mpn-dropdown-wrap')) return;
        document.querySelectorAll('.mpn-dropdown-menu.open').forEach(el => {
          el.classList.remove('open');
          el.previousElementSibling?.setAttribute('aria-expanded', 'false');
        });
      });
    }
    ddTrigger.onclick = e => {
      e.stopPropagation();
      const willOpen = !ddMenu.classList.contains('open');
      ddMenu.classList.toggle('open', willOpen);
      ddTrigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    };
    ddMenu.querySelectorAll<HTMLButtonElement>('[data-mpn-pick-phase]').forEach(item => {
      item.onclick = () => {
        const key = item.getAttribute('data-mpn-pick-phase');
        ddMenu.classList.remove('open');
        if (key) opts.onSelectPhase(key);
      };
    });
  }

  stepperBar.querySelector('.mpn-step-plus')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('builderPhaseAddMenuBtn')?.click();
  });
}
