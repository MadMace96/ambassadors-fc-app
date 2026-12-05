import { getDrillVideoUrl } from '../../shared/utils/media.ts';

export interface AppendDrillOptions {
  stationPrefix?: string;
  targetPartIdx?: number;
}

export function appendDrillToCurrentSessionTask(
  currentSessionParts: any[],
  d: any,
  options: AppendDrillOptions = {},
  callbacks: {
    markSessionDirty: (dirty: boolean) => void;
    renderSessionParts: () => void;
  }
): boolean {
  if (!d) return false;
  const stationPrefix = String(options.stationPrefix || '').trim();
  const formattedTitle = stationPrefix ? stationPrefix + ' — ' + d.title : d.title;
  const targetPartIdx = typeof options.targetPartIdx === 'number' ? options.targetPartIdx : -1;

  const clonedVariations = Array.isArray(d.videoVariations)
    ? JSON.parse(JSON.stringify(d.videoVariations))
    : [];

  if (targetPartIdx >= 0 && currentSessionParts[targetPartIdx]) {
    const existing = currentSessionParts[targetPartIdx];
    existing.type = (d.category || existing.type || 'technical').toLowerCase();
    existing.title = formattedTitle;
    existing.duration = d.duration || existing.duration || 15;
    existing.gifUrl = d.gifUrl || '';
    existing.youtubeUrl = getDrillVideoUrl(d);
    existing.videoUrl = getDrillVideoUrl(d);
    existing.videoVariations = clonedVariations;
    existing.channelName = d.channelName || '';
    existing.channelUrl = d.channelUrl || '';
    existing.extraLinks = d.extraLinks || '';
    existing.coachingPoints = d.coachingPoints || '';
    existing.notes = d.notes || '';
  } else {
    const drillVidUrl = getDrillVideoUrl(d);
    currentSessionParts.push({
      id: 'part_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      type: (d.category || 'technical').toLowerCase(),
      title: formattedTitle,
      duration: d.duration || 15,
      gifUrl: d.gifUrl || '',
      youtubeUrl: drillVidUrl,
      videoUrl: drillVidUrl,
      videoVariations: clonedVariations,
      channelName: d.channelName || '',
      channelUrl: d.channelUrl || '',
      extraLinks: d.extraLinks || '',
      referenceLinks: '',
      teamTalkVideos: [],
      warmupVideos: [],
      coachingPoints: d.coachingPoints || '',
      notes: d.notes || '',
      scrimmageGuests: [],
      scrimmageNavy: [],
      scrimmageWhite: [],
      scrimmageNavyFormation: '4-2-2',
      scrimmageWhiteFormation: '4-2-2',
      scrimmageNavySlots: [],
      scrimmageWhiteSlots: []
    });
  }

  callbacks.markSessionDirty(true);
  callbacks.renderSessionParts();
  return true;
}

export function buildPreviewDemoRosterAndSessions(tName: string, todayStr: string, templateParts: any[]) {
  const demoRoster = [
    { id: 'demo_1', name: 'Eli Elliot', positions: ['GK'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: 'demo_2', name: 'Clay Blaser', positions: ['CB'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: 'demo_3', name: 'Graham Ertel', positions: ['WB', 'CB'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: 'demo_4', name: 'Drew Delvin', positions: ['CM'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: 'demo_5', name: 'Kyle Ritzman', positions: ['AM'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: 'demo_6', name: 'JD Crowley', positions: ['ST'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 }
  ];
  return {
    roster: demoRoster,
    sessions: [
      {
        id: 'demo_sess_1',
        isDemoSeed: true,
        updatedAt: 0,
        team: tName,
        title: 'First-Touch Control & Combination Play',
        date: todayStr,
        coach: 'Ambassadors FC Staff',
        parts: JSON.parse(JSON.stringify(templateParts)),
        attendanceSnapshot: []
      }
    ]
  };
}
