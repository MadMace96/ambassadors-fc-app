import { DEFAULT_CLUB_BRANDING } from '../../shared/constants.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { extractMonthKeyFromDate } from '../drills/curriculumAnalytics.ts';

export function renderDocGovernanceSettingsView(ctx: {
  isClubAdmin: boolean;
  seasonsRegistry: Record<string, any>;
  archivedSeasonSnapshots: Record<string, any>;
  clubBranding: Record<string, any>;
  docCurriculumThemes: Record<string, any>;
  clubTeamsRegistry: Array<Record<string, any>>;
  computeDefaultSeasonCode: () => string;
  getDocThemeForMonth: (monthKey: string) => Record<string, any> | null;
  evaluateTeamDocCompliance: (teamName: string, monthKey: string) => { total: number; aligned: number; pct: number };
  saveGovernanceLocalStores: () => void;
  persistCurrentTeamState: () => void;
  renderCalendar: () => void;
  renderSessionDocThemeBanner: () => void;
  showToast: (msg: string) => void;
}): void {
  const {
    isClubAdmin,
    seasonsRegistry,
    archivedSeasonSnapshots,
    clubBranding,
    docCurriculumThemes,
    clubTeamsRegistry,
    computeDefaultSeasonCode,
    getDocThemeForMonth,
    evaluateTeamDocCompliance,
    saveGovernanceLocalStores,
    persistCurrentTeamState,
    renderCalendar,
    renderSessionDocThemeBanner,
    showToast
  } = ctx;

  const seasonSumEl = document.getElementById('settingsSeasonSummaryText');
  if (seasonSumEl) {
    const activeSid = (seasonsRegistry && seasonsRegistry.activeSeasonId) || computeDefaultSeasonCode();
    const archCount = Object.keys(archivedSeasonSnapshots || {}).length;
    seasonSumEl.textContent =
      'Active Season: ' +
      activeSid +
      ' • ' +
      archCount +
      ' Archived Snapshot' +
      (archCount === 1 ? '' : 's') +
      ' • Multi-year player IDPs linked cleanly.';
  }
  if (!isClubAdmin) return;

  const brand: Record<string, any> = Object.assign({}, DEFAULT_CLUB_BRANDING, clubBranding || {});
  const bNameEl = document.getElementById('brandingClubNameInput') as HTMLInputElement | null;
  const bCrestEl = document.getElementById('brandingCrestUrlInput') as HTMLInputElement | null;
  const bCrestPreviewEl = document.getElementById('brandingCrestPreview') as HTMLImageElement | null;
  const bCrestStatusEl = document.getElementById('brandingCrestStatusText');
  const clearCrestBtn = document.getElementById('clearBrandingCrestBtn') as HTMLButtonElement | null;
  const bPrimEl = document.getElementById('brandingPrimaryColorInput') as HTMLInputElement | null;
  const bAccEl = document.getElementById('brandingAccentColorInput') as HTMLInputElement | null;
  const bMottoEl = document.getElementById('brandingPrintMottoInput') as HTMLInputElement | null;
  const activeCrest = brand.crestUrl || 'Logo-ambassadors.png';
  const isDefaultCrest = !activeCrest || activeCrest === 'Logo-ambassadors.png';
  if (bNameEl && bNameEl !== document.activeElement) bNameEl.value = brand.clubName || 'Ambassadors FC';
  if (bCrestEl && bCrestEl !== document.activeElement) bCrestEl.value = activeCrest;
  if (bCrestPreviewEl) bCrestPreviewEl.src = activeCrest;
  if (bCrestStatusEl) {
    bCrestStatusEl.textContent = isDefaultCrest
      ? 'Default Ambassadors FC crest'
      : activeCrest.startsWith('data:image/')
        ? 'Custom uploaded crest'
        : 'Custom crest image';
  }
  if (clearCrestBtn) clearCrestBtn.style.display = isDefaultCrest ? 'none' : 'inline-flex';
  if (bPrimEl && bPrimEl !== document.activeElement) {
    bPrimEl.value = /^#[0-9a-f]{6}$/i.test(brand.primaryColor) ? brand.primaryColor : '#0A2647';
  }
  if (bAccEl && bAccEl !== document.activeElement) {
    bAccEl.value = /^#[0-9a-f]{6}$/i.test(brand.accentColor) ? brand.accentColor : '#059669';
  }
  if (bMottoEl && bMottoEl !== document.activeElement) {
    bMottoEl.value = brand.printMotto || brand.printHeaderMotto || '';
  }

  const monthInp = document.getElementById('docThemeMonthInput') as HTMLInputElement | null;
  const defaultMonthKey = extractMonthKeyFromDate(getLocalTodayIso()) || '2026-12';
  if (monthInp && !monthInp.value) monthInp.value = defaultMonthKey;

  const themesListEl = document.getElementById('docThemesListContainer');
  const sortedMonths = Object.keys(docCurriculumThemes || {}).sort((a, b) => b.localeCompare(a));
  if (themesListEl) {
    themesListEl.innerHTML =
      sortedMonths.length === 0
        ? '<div style="font-size:0.74rem;color:#64748b;padding:8px;border:1px dashed #cbd5e1;border-radius:8px;background:#ffffff;">No monthly DOC curriculum themes set yet. Add one above to guide coaches club-wide.</div>'
        : sortedMonths
            .map(mk => {
              const t = docCurriculumThemes[mk];
              const kws = Array.isArray(t.keywords) ? t.keywords.join(', ') : '';
              return (
                '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #cbd5e1;border-radius:9px;padding:8px 10px;">' +
                  '<div style="flex:1;min-width:200px;">' +
                    '<div style="display:flex;align-items:center;gap:6px;">' +
                      '<span class="badge badge-navy">' + escapeHtml(mk) + '</span>' +
                      '<strong style="font-size:0.82rem;color:#0A2647;">' + escapeHtml(t.title) + '</strong>' +
                    '</div>' +
                    (t.guidance ? '<div style="font-size:0.72rem;color:#475569;margin-top:2px;">' + escapeHtml(t.guidance) + '</div>' : '') +
                    (kws ? '<div style="font-size:0.67rem;color:#64748b;margin-top:2px;">Keywords: ' + escapeHtml(kws) + '</div>' : '') +
                  '</div>' +
                  '<button type="button" class="btn btn-outline btn-sm delete-doc-theme-btn" data-month="' + escapeHtml(mk) + '" style="color:#dc2626;border-color:#fecaca;padding:3px 7px;font-size:0.7rem;">&times;</button>' +
                '</div>'
              );
            })
            .join('');

    themesListEl.querySelectorAll('.delete-doc-theme-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const mk = btn.getAttribute('data-month');
        if (mk && docCurriculumThemes[mk]) {
          delete docCurriculumThemes[mk];
          saveGovernanceLocalStores();
          persistCurrentTeamState();
          renderDocGovernanceSettingsView(ctx);
          renderCalendar();
          renderSessionDocThemeBanner();
          showToast('Removed DOC theme for ' + mk);
        }
      };
    });
  }

  const compSel = document.getElementById('complianceMonthSelect') as HTMLSelectElement | null;
  const compBox = document.getElementById('docComplianceDashboardContainer');
  const monthOptions = Array.from(new Set([defaultMonthKey, ...sortedMonths])).sort((a, b) => b.localeCompare(a));
  if (compSel) {
    const prevVal = compSel.value || monthOptions[0];
    compSel.innerHTML = monthOptions
      .map(mk => {
        const th = getDocThemeForMonth(mk);
        return (
          '<option value="' +
          escapeHtml(mk) +
          '"' +
          (mk === prevVal ? ' selected' : '') +
          '>' +
          escapeHtml(mk + (th ? ' — ' + th.title : ' (No Theme Set)')) +
          '</option>'
        );
      })
      .join('');
  }
  if (compBox) {
    const selectedMk = (compSel && compSel.value) || monthOptions[0];
    const th = getDocThemeForMonth(selectedMk);
    if (!th) {
      compBox.innerHTML =
        '<div style="font-size:0.74rem;color:#64748b;padding:8px;background:#ffffff;border:1px dashed #cbd5e1;border-radius:8px;">Save a DOC curriculum focus for ' +
        escapeHtml(selectedMk) +
        ' to track club-wide team session alignment.</div>';
    } else {
      compBox.innerHTML = clubTeamsRegistry
        .map(team => {
          const res = evaluateTeamDocCompliance(team.name, selectedMk);
          return (
            '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:9px;padding:8px 11px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">' +
                '<strong style="font-size:0.8rem;color:#0A2647;">' + escapeHtml(team.name) + '</strong>' +
                '<span style="font-size:0.72rem;font-weight:800;color:' + (res.pct >= 70 ? '#065f46' : '#92400e') + ';">' +
                  (res.total > 0 ? res.aligned + ' / ' + res.total + ' aligned (' + res.pct + '%)' : '0 sessions in ' + escapeHtml(selectedMk)) +
                '</span>' +
              '</div>' +
              '<div class="compliance-bar-track"><div class="compliance-bar-fill" style="width:' + res.pct + '%;"></div></div>' +
            '</div>'
          );
        })
        .join('');
    }
  }
}
