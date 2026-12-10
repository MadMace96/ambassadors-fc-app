import { escapeHtml } from '../../shared/utils/text.ts';
import { ensureStandardTeamTalkPart, getSessionPartTypeDisplayLabel } from './templates.ts';

export async function requestAiSessionSynthesis(params: {
  theme: string;
  targetDurationMins: number;
  expectedAttendance: number;
  docFocus: string;
  squadGaps: string[];
  candidateDrills: Array<Record<string, any>>;
}): Promise<Record<string, any>> {
  const resp = await fetch('/api/synthesize-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'session',
      theme: params.theme,
      tacticalTheme: params.theme,
      targetDurationMins: params.targetDurationMins,
      totalDurationMins: params.targetDurationMins,
      expectedAttendance: params.expectedAttendance,
      docFocus: params.docFocus,
      docMonthlyFocus: params.docFocus,
      squadGaps: params.squadGaps,
      rubricGaps: params.squadGaps,
      drills: params.candidateDrills,
      drillCatalog: params.candidateDrills
    })
  });
  const raw = await resp.json();
  if (!resp.ok) throw new Error(raw.error || 'AI session synthesis failed');
  const plan: Record<string, any> = raw && raw.plan && typeof raw.plan === 'object' ? raw.plan : raw;
  if (!Array.isArray(plan.blocks) && Array.isArray(plan.recommendedParts)) {
    plan.blocks = plan.recommendedParts.map((part: Record<string, any>) => ({
      partType: part.partType || 'technical',
      drillId: part.drillId || '',
      drillTitle: part.drillTitle || (part.drillId ? part.title || '' : ''),
      title: part.title || '',
      duration: Number(part.duration) || 15,
      coachingPoints: Array.isArray(part.coachingPoints)
        ? part.coachingPoints
        : Array.isArray(plan.coachingCues)
          ? plan.coachingCues
          : [],
      notes: [part.rationale, part.attendanceAdaptation].filter(Boolean).join(' ')
    }));
  }
  if (!plan.summary && plan.sessionFocusSummary) {
    plan.summary = plan.sessionFocusSummary;
  }
  return plan;
}

export function renderAiSessionPlanPreviewHtml(plan: Record<string, any>, fallbackTheme: string): string {
  const blocks: Array<Record<string, any>> = Array.isArray(plan.blocks) ? plan.blocks : [];
  return (
    '<div style="background:#ecfdf5;border:1px solid #86efac;border-radius:10px;padding:10px 12px;margin-bottom:8px;">' +
      '<div style="font-size:0.94rem;font-weight:900;color:#065f46;">' + escapeHtml(plan.sessionTitle || fallbackTheme) + '</div>' +
      '<div style="font-size:0.75rem;color:#334155;margin-top:2px;">' + escapeHtml(plan.summary || '') + '</div>' +
    '</div>' +
    blocks
      .map(
        (b, bIdx) =>
          '<div class="ai-rec-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
              '<div><span class="badge badge-navy">' + escapeHtml(b.partType || 'technical') + '</span> <strong style="font-size:0.84rem;color:#0A2647;">' + (bIdx + 1) + '. ' + escapeHtml(b.title || '') + '</strong></div>' +
              '<span class="badge badge-emerald">' + (b.duration || 15) + ' min</span>' +
            '</div>' +
            (b.drillTitle ? '<div style="font-size:0.72rem;color:#1e4e8c;font-weight:700;margin-top:3px;">Library Drill: ' + escapeHtml(b.drillTitle) + '</div>' : '') +
            (Array.isArray(b.coachingPoints) && b.coachingPoints.length
              ? '<div style="font-size:0.73rem;color:#334155;margin-top:4px;"><strong>Coaching Points:</strong> ' + escapeHtml(b.coachingPoints.join(' • ')) + '</div>'
              : '') +
            (b.notes ? '<div style="font-size:0.71rem;color:#64748b;margin-top:2px;">' + escapeHtml(b.notes) + '</div>' : '') +
          '</div>'
      )
      .join('')
  );
}

export function buildSessionPartsFromAiPlan(
  plan: Record<string, any>,
  drillLibrary: Array<Record<string, any>>,
  hasVisibleDrillContent: (d: Record<string, any>) => boolean
): Array<Record<string, any>> {
  const validDrills = (Array.isArray(drillLibrary) ? drillLibrary : []).filter(hasVisibleDrillContent);
  const blocks: Array<Record<string, any>> = Array.isArray(plan.blocks) ? plan.blocks : [];
  const builtParts = blocks.map((b, idx) => {
    const pType = String(b.partType || 'technical').trim().toLowerCase();
    const matchedDrill = validDrills.find(
      d =>
        (b.drillId && String(d.id || '') === String(b.drillId)) ||
        (b.drillTitle && String(d.title || '').trim().toLowerCase() === String(b.drillTitle).trim().toLowerCase())
    );
    const cpText =
      Array.isArray(b.coachingPoints) && b.coachingPoints.length
        ? b.coachingPoints.map((line: string) => '• ' + String(line).replace(/^•\s*/, '')).join('\n')
        : matchedDrill
          ? matchedDrill.coachingPoints || ''
          : '';
    return {
      id: 'part_ai_' + Date.now() + '_' + idx,
      type: pType,
      title: b.title || (matchedDrill ? matchedDrill.title : getSessionPartTypeDisplayLabel(pType)),
      duration: Number(b.duration || (matchedDrill && matchedDrill.duration) || 15),
      gifUrl: matchedDrill ? matchedDrill.gifUrl || '' : '',
      youtubeUrl: matchedDrill ? matchedDrill.youtubeUrl || '' : '',
      videoUrl: matchedDrill ? matchedDrill.videoUrl || '' : '',
      creator: matchedDrill ? matchedDrill.creator || '' : '',
      tags: matchedDrill && Array.isArray(matchedDrill.tags) ? [...matchedDrill.tags] : [],
      coachingPoints: cpText,
      notes: b.notes || (matchedDrill ? matchedDrill.notes || '' : ''),
      extraLinks: matchedDrill && Array.isArray(matchedDrill.extraLinks) ? JSON.parse(JSON.stringify(matchedDrill.extraLinks)) : [],
      referenceLinks: '',
      teamTalkVideos: [],
      scrimmageGuests: [],
      scrimmageNavy: [],
      scrimmageWhite: [],
      scrimmageNavyFormation: '4-2-2',
      scrimmageWhiteFormation: '4-2-2',
      scrimmageNavySlots: [],
      scrimmageWhiteSlots: []
    };
  });
  return ensureStandardTeamTalkPart(builtParts, String(plan.teamTalkFocus || ''));
}
