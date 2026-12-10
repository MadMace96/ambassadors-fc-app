import { DEFAULT_CLUB_BRANDING } from '../../shared/constants.ts';
import { countEvaluationRatedFields } from '../../shared/utils/evaluation.ts';
import { shadeHexColor } from '../../shared/utils/text.ts';

export function computeDefaultSeasonCode(): string {
  const d = new Date();
  const y = d.getFullYear();
  return d.getMonth() >= 7 ? y + '-' + (y + 1) : y - 1 + '-' + y;
}

export function applyClubBrandingThemeView(clubBranding: Record<string, any> | null | undefined): void {
  const brand = Object.assign({}, DEFAULT_CLUB_BRANDING, clubBranding || {});
  const primary = /^#[0-9a-f]{6}$/i.test(brand.primaryColor) ? brand.primaryColor : DEFAULT_CLUB_BRANDING.primaryColor;
  const accent = /^#[0-9a-f]{6}$/i.test(brand.accentColor) ? brand.accentColor : DEFAULT_CLUB_BRANDING.accentColor;
  const primaryMid = /^#[0-9a-f]{6}$/i.test(brand.primaryMidColor) ? brand.primaryMidColor : shadeHexColor(primary, 0.22);
  const accentDark: string = brand.accentDarkColor && /^#[0-9a-f]{6}$/i.test(brand.accentDarkColor)
    ? brand.accentDarkColor
    : shadeHexColor(accent, -0.2);

  if (typeof document !== 'undefined' && document.documentElement) {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--afc-primary', primary);
    rootStyle.setProperty('--afc-primary-mid', primaryMid);
    rootStyle.setProperty('--afc-accent', accent);
    rootStyle.setProperty('--afc-accent-dark', accentDark);

    const clubLabel = (brand.clubName || 'Ambassadors FC').trim() || 'Ambassadors FC';
    document.title = clubLabel + ' — Session & Lineup Planner';
    const topTitleEl = document.getElementById('topBarClubTitleText');
    const authTitleEl = document.getElementById('authGateClubTitleText');
    const topCrestEl = document.getElementById('topBarClubCrestImg') as HTMLImageElement | null;
    const authCrestEl = document.getElementById('authGateClubCrestImg') as HTMLImageElement | null;
    if (topTitleEl) topTitleEl.textContent = clubLabel;
    if (authTitleEl) authTitleEl.textContent = clubLabel;
    const crestSrc = (brand.crestUrl || '').trim() || 'Logo-ambassadors.png';
    if (topCrestEl && topCrestEl.getAttribute('src') !== crestSrc) topCrestEl.src = crestSrc;
    if (authCrestEl && authCrestEl.getAttribute('src') !== crestSrc) authCrestEl.src = crestSrc;
  }
}

export function saveGovernanceLocalStoresTask(stores: {
  seasonsRegistry: Record<string, any>;
  archivedSeasonSnapshots: Record<string, any>;
  permanentPlayersRegistry: Record<string, any>;
  docCurriculumThemes: Record<string, any>;
  clubBranding: Record<string, any>;
  clubTaxonomy?: Record<string, any>;
}): void {
  try {
    localStorage.setItem('afc_seasons_registry', JSON.stringify(stores.seasonsRegistry));
    localStorage.setItem('afc_archived_season_snapshots', JSON.stringify(stores.archivedSeasonSnapshots));
    localStorage.setItem('afc_permanent_players_registry', JSON.stringify(stores.permanentPlayersRegistry));
    localStorage.setItem('afc_doc_curriculum_themes', JSON.stringify(stores.docCurriculumThemes));
    localStorage.setItem('afc_club_branding', JSON.stringify(stores.clubBranding));
    if (stores.clubTaxonomy && typeof stores.clubTaxonomy === 'object') {
      localStorage.setItem('afc_club_taxonomy', JSON.stringify(stores.clubTaxonomy));
    }
  } catch {
    /* ignore */
  }
}

export function ensurePlayerIdentityId(p: Record<string, any> | null | undefined): string {
  if (!p) return '';
  if (!p.playerIdentityId || !String(p.playerIdentityId).trim()) {
    const slugName =
      String(p.name || 'player')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'player';
    p.playerIdentityId = String(p.id || 'pid_' + slugName + '_' + Math.random().toString(36).slice(2, 6));
  }
  return String(p.playerIdentityId);
}

export function syncPlayerToPermanentRegistryTask(
  p: Record<string, any> | null | undefined,
  teamName: string | undefined,
  ctx: {
    activeTeamName: string;
    seasonsRegistry: Record<string, any>;
    permanentPlayersRegistry: Record<string, any>;
  }
): void {
  if (!p || !p.name) return;
  const pid = ensurePlayerIdentityId(p);
  const tName = teamName || ctx.activeTeamName || 'Club Roster';
  const activeSeason = (ctx.seasonsRegistry && ctx.seasonsRegistry.activeSeasonId) || computeDefaultSeasonCode();
  const existing =
    ctx.permanentPlayersRegistry[pid] && typeof ctx.permanentPlayersRegistry[pid] === 'object'
      ? ctx.permanentPlayersRegistry[pid]
      : { playerIdentityId: pid, teamHistory: [] };

  existing.playerIdentityId = pid;
  existing.name = p.name;
  existing.jerseyNumber = p.jerseyNumber || existing.jerseyNumber || '';
  existing.preferredFoot = p.preferredFoot || existing.preferredFoot || '';
  existing.positions = Array.isArray(p.positions) ? [...p.positions] : existing.positions || [];
  existing.updatedAt = Date.now();

  if (!Array.isArray(existing.teamHistory)) existing.teamHistory = [];
  const historyKey = activeSeason + '::' + tName;
  const evalObj = p.evaluations && typeof p.evaluations === 'object' ? JSON.parse(JSON.stringify(p.evaluations)) : {};
  const ratedWins = ['session_1', 'session_2', 'session_3'].filter(wId => {
    const doc = evalObj[wId];
    return doc && countEvaluationRatedFields(doc) > 0;
  }).length;

  const histEntry = {
    historyKey,
    seasonId: activeSeason,
    teamName: tName,
    jerseyNumber: p.jerseyNumber || '',
    positions: Array.isArray(p.positions) ? [...p.positions] : [],
    rubricRole: p.rubricRole || '',
    superpowers: p.superpowers || '',
    nextLevelFocus: p.nextLevelFocus || '',
    completedReviewsCount: ratedWins,
    evaluations: evalObj,
    updatedAt: Date.now()
  };
  const idx = existing.teamHistory.findIndex(
    (h: Record<string, any>) => h && (h.historyKey === historyKey || (h.seasonId === activeSeason && h.teamName === tName))
  );
  if (idx >= 0) existing.teamHistory[idx] = histEntry;
  else existing.teamHistory.unshift(histEntry);

  ctx.permanentPlayersRegistry[pid] = existing;
}
