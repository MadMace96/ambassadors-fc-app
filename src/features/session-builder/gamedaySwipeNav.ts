import { bindHorizontalSwipeNav, triggerPaneSlideAnimation } from '../../shared/utils/swipeNav.ts';

export interface GamedaySwipeNavOptions {
  getAvailablePages: () => string[];
  getCurrentPage: () => string;
  setPage: (pageKey: string) => void;
}

const GAMEDAY_IGNORE_SELECTOR =
  '#gamePitch, #largeFieldPitchSurface, #statPitchInteractiveSurface, .pitch-token, .bench-chip, .pitch-wrapper, .gd-squad-row, .gd-lineup-actions-menu, .gd-attendance-actions-menu, .film-subtab-dropdown-menu, #gameVoiceSheet, #gameVoicePeekHandle';

export function bindGamedaySwipeNavigation(opts: GamedaySwipeNavOptions): void {
  if (typeof document === 'undefined') return;
  const gamedaySection = document.getElementById('tab-gameday');
  if (!gamedaySection) return;

  bindHorizontalSwipeNav<string>({
    rootEl: gamedaySection,
    getAvailable: opts.getAvailablePages,
    getCurrent: opts.getCurrentPage,
    extraIgnoreSelector: GAMEDAY_IGNORE_SELECTOR,
    onStep: (nextPage, direction) => {
      opts.setPage(nextPage);
      const panel = document.querySelector<HTMLElement>(
        '.gameday-subpage-panel[data-gameday-panel="' + nextPage + '"]'
      );
      triggerPaneSlideAnimation(panel, direction);
      window.scrollTo({ top: Math.min(window.scrollY, 140), behavior: 'smooth' });
    }
  });
}

