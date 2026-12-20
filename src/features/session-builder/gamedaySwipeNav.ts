import { bindHorizontalSwipeNav, triggerPaneSlideAnimation } from '../../shared/utils/swipeNav.ts';
import { isGamedayFullscreen } from '../gameday/gamedayFullscreen.ts';

export interface GamedaySwipeNavOptions {
  getAvailablePages: () => string[];
  getCurrentPage: () => string;
  setPage: (pageKey: string) => void;
}

const GAMEDAY_IGNORE_SELECTOR =
  '#gamePitch, #largeFieldPitchSurface, #largeGamePitchCanvas, #statPitchInteractiveSurface, .scrimmage-large-sidebar, .scrimmage-large-pitch-stage, .pitch-token, .bench-chip, .lf-game-bench-chip, .lf-gd-bench-card, .lf-assigned-row, .pitch-wrapper, .gd-squad-row, .gd-lineup-actions-menu, .gd-attendance-actions-menu, .film-subtab-dropdown-menu, #gameVoiceSheet, #gameVoicePeekHandle';

export function bindGamedaySwipeNavigation(opts: GamedaySwipeNavOptions): void {
  if (typeof document === 'undefined') return;
  const gamedaySection = document.getElementById('tab-gameday');
  if (!gamedaySection) return;

  const handleStep = (nextPage: string, direction: 'next' | 'prev') => {
    opts.setPage(nextPage);
    const panel = document.querySelector<HTMLElement>(
      '.gameday-subpage-panel[data-gameday-panel="' + nextPage + '"]'
    );
    triggerPaneSlideAnimation(panel, direction);
    window.scrollTo({ top: Math.min(window.scrollY, 140), behavior: 'smooth' });
  };

  bindHorizontalSwipeNav<string>({
    rootEl: gamedaySection,
    getAvailable: opts.getAvailablePages,
    getCurrent: opts.getCurrentPage,
    extraIgnoreSelector: GAMEDAY_IGNORE_SELECTOR,
    onStep: handleStep
  });

  const largeFieldModal = document.getElementById('scrimmageLargeFieldModal');
  if (largeFieldModal) {
    bindHorizontalSwipeNav<string>({
      rootEl: largeFieldModal,
      getAvailable: opts.getAvailablePages,
      getCurrent: opts.getCurrentPage,
      extraIgnoreSelector: GAMEDAY_IGNORE_SELECTOR,
      isEnabled: () =>
        isGamedayFullscreen() &&
        largeFieldModal.classList.contains('open') &&
        largeFieldModal.classList.contains('is-gd-unified-fs'),
      onStep: handleStep
    });
  }
}

