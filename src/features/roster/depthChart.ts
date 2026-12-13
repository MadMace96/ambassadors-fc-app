import { escapeHtml } from '../../shared/utils/text.ts';

const DEPTH_STAFF_ROLES = new Set(['Club Admin', 'Head Coach', 'Assistant Coach']);

export function canManageDepthChart(role: unknown, isDeveloperOverride = false): boolean {
  const cleanRole = String(role || '').trim();
  if (cleanRole === 'Player' || cleanRole === 'Team Manager') return false;
  if (DEPTH_STAFF_ROLES.has(cleanRole)) return true;
  return Boolean(isDeveloperOverride && !cleanRole);
}

export function normalizeDepthRankings(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([pos, rankVal]) => {
    const cleanPos = String(pos || '').trim().toUpperCase();
    const num = Number(rankVal);
    if (cleanPos && Number.isFinite(num) && num >= 1 && num <= 30) {
      out[cleanPos] = Math.floor(num);
    }
  });
  return out;
}

export function getPlayerDepthRankForPos(player: Record<string, any> | null | undefined, posTag: string): number {
  if (!player || !player.depthRankings || typeof player.depthRankings !== 'object') return 999;
  const key = String(posTag || '').trim().toUpperCase();
  const exact = Number((player.depthRankings as Record<string, unknown>)[key]);
  if (Number.isFinite(exact) && exact >= 1) return Math.floor(exact);
  return 999;
}

export function renderPlayerDepthChartEditor(params: {
  containerId?: string;
  player: Record<string, any>;
  positions: string[];
  currentUserRole: string;
}): void {
  const host = document.getElementById(params.containerId || 'playerDepthChartCard');
  if (!host) return;
  if (!canManageDepthChart(params.currentUserRole)) {
    host.style.display = 'none';
    host.innerHTML = '';
    return;
  }
  const cleanPositions = Array.isArray(params.positions)
    ? Array.from(new Set(params.positions.map(p => String(p || '').trim().toUpperCase()).filter(Boolean)))
    : [];
  const rankings = normalizeDepthRankings(params.player.depthRankings);

  if (cleanPositions.length === 0) {
    host.style.display = 'block';
    host.innerHTML =
      '<div style="font-size:0.78rem;font-weight:800;color:#0A2647;">Staff-Only Positional Depth Chart</div>' +
      '<div style="font-size:0.74rem;color:#64748b;margin-top:4px;">Select at least one position above to assign 1–N depth chart rankings for Game Day autofill.</div>';
    return;
  }

  host.style.display = 'block';
  const rankOptions = (selected: number) =>
    '<option value="">Unranked</option>' +
    Array.from({ length: 10 }, (_, idx) => {
      const rank = idx + 1;
      return '<option value="' + rank + '"' + (selected === rank ? ' selected' : '') + '>#' + rank + '</option>';
    }).join('');

  host.innerHTML =
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
      '<span style="font-size:0.8rem;font-weight:900;color:#0A2647;">Staff-Only Positional Depth Chart Rankings</span>' +
      '<span style="font-size:0.7rem;color:#64748b;font-weight:700;">Hidden from Players &amp; Team Managers • Drives Game Day Autofill</span>' +
    '</div>' +
    '<div class="depth-chart-pos-grid">' +
      cleanPositions
        .map((pos, idx) => {
          const val = rankings[pos] || 0;
          return (
            '<div class="depth-rank-cell">' +
              '<span style="font-size:0.78rem;font-weight:900;color:#0A2647;">' +
                escapeHtml(pos) + (idx === 0 ? ' <small style="color:#059669;">(1°)</small>' : '') +
              '</span>' +
              '<select class="select depth-rank-select" data-depth-pos="' + escapeHtml(pos) + '" style="width:auto;min-height:32px;padding:3px 6px;font-size:0.76rem;font-weight:800;">' +
                rankOptions(val) +
              '</select>' +
            '</div>'
          );
        })
        .join('') +
    '</div>';
}

export function readDepthRankingsFromDom(containerId = 'playerDepthChartCard'): Record<string, number> {
  const host = document.getElementById(containerId);
  if (!host) return {};
  const next: Record<string, number> = {};
  host.querySelectorAll<HTMLSelectElement>('.depth-rank-select').forEach(sel => {
    const pos = String(sel.getAttribute('data-depth-pos') || '').trim().toUpperCase();
    const num = parseInt(sel.value || '', 10);
    if (pos && Number.isFinite(num) && num >= 1) {
      next[pos] = num;
    }
  });
  return next;
}

export function normalizePositionTagList(rawStr: unknown, filterTokenFn?: (s: string) => boolean): string[] {
  return Array.from(
    new Set(
      String(rawStr || '')
        .split(/[,/|&]+/)
        .map(s => {
          const up = s.trim().toUpperCase();
          return up === 'LWB' ? 'LB' : up === 'RWB' ? 'RB' : up;
        })
        .filter(s => Boolean(s) && (!filterTokenFn || !filterTokenFn(s)))
    )
  );
}
