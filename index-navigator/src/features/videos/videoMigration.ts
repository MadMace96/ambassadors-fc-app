import type { DrillRecord, VideoRecord } from '../../shared/contracts.ts';
import { canonicalDrillMediaId, getDrillVideoUrl } from '../../shared/utils/media.ts';

export const SEED_TECHNICAL_VIMEO_DRILLS: VideoRecord[] = [
  {
    title: 'Session Structure',
    category: '1v1 Technical Drills',
    subCategory: '1v1 Technical',
    url: 'https://vimeo.com/1034188146/0a26eadcd9',
    tags: ['Technical', 'Session Structure']
  },
  {
    title: 'Warm Up Routine',
    category: '1v1 Technical Drills',
    subCategory: 'Warm-Up',
    url: 'https://vimeo.com/1014339115/8566547916',
    tags: ['Warm-Up', 'Technical']
  },
  {
    title: 'Real Madrid Warm Up',
    category: '1v1 Technical Drills',
    subCategory: 'Warm-Up',
    url: 'https://vimeo.com/991215512/f2405d8f92',
    tags: ['Warm-Up', 'Technical']
  }
];

export function isTechnicalVideoEntry(v: VideoRecord | Record<string, any> | null | undefined): boolean {
  if (!v) return false;
  const cat = String(v.category || '').trim().toLowerCase();
  return cat.includes('1v1') || /^technical(\s+drills?)?$/i.test(cat) || /technical\s+drills?/i.test(cat);
}

export function convertVideoToDrillObject(v: VideoRecord | Record<string, any> | null | undefined): DrillRecord & {
  videoUrl: string;
  isMigratedTechnicalVideo: boolean;
} {
  const src = (v || {}) as Record<string, any>;
  const titleClean = String(src.title || 'Technical Drill').trim();
  const rawUrl = String(src.url || '').trim();
  const mediaKey = canonicalDrillMediaId(rawUrl).replace(/[^a-z0-9]/gi, '_');
  const inferredSub =
    String(src.subCategory || '').trim() ||
    (/warm[\s-]?up/i.test(titleClean) ? 'Warm-Up' : '1v1 Technical');
  const baseTags = Array.isArray(src.tags) ? src.tags.slice() : [];
  if (!baseTags.some((t: string) => /technical/i.test(t))) baseTags.unshift('Technical');
  return {
    id: 'drill_tech_vid_' + (mediaKey || Date.now()),
    title: titleClean,
    category: 'Technical',
    subCategory: inferredSub,
    duration: 15,
    tags: baseTags,
    gifUrl: '',
    youtubeUrl: rawUrl,
    videoUrl: rawUrl,
    channelName: src.channelName || '',
    channelUrl: src.channelUrl || '',
    extraLinks: '',
    coachingPoints: '',
    notes: '',
    isMigratedTechnicalVideo: true,
    customEdited: Boolean(src.customEdited),
    updatedAt: Number(src.updatedAt || 0)
  };
}

export function mergeMigratedDrillsIntoDrillLibrary(
  videoEntries: Array<VideoRecord | Record<string, any>>,
  drillLibrary: Array<DrillRecord & Record<string, any>>
): boolean {
  if (!Array.isArray(videoEntries) || videoEntries.length === 0) return false;
  const existingByKey = new Map<string, DrillRecord & Record<string, any>>();
  drillLibrary.forEach(d => {
    if (!d) return;
    const vidUrl = getDrillVideoUrl(d);
    if (vidUrl) {
      const mk = canonicalDrillMediaId(vidUrl);
      if (mk) existingByKey.set(mk, d);
    }
    if (d.title) existingByKey.set('title:' + String(d.title).trim().toLowerCase(), d);
  });

  let changed = false;
  videoEntries.forEach(v => {
    if (!v || !v.url) return;
    const mKey = canonicalDrillMediaId(v.url);
    const tKey = v.title ? 'title:' + String(v.title).trim().toLowerCase() : '';
    const match = (mKey && existingByKey.get(mKey)) || (tKey && existingByKey.get(tKey));
    if (match) {
      if (match.deleted) return;
      if (!getDrillVideoUrl(match)) {
        match.videoUrl = v.url;
        match.youtubeUrl = v.url;
        changed = true;
      }
      if (!match.isMigratedTechnicalVideo) {
        match.isMigratedTechnicalVideo = true;
        changed = true;
      }
      return;
    }
    const drillObj = convertVideoToDrillObject(v);
    drillLibrary.push(drillObj);
    if (mKey) existingByKey.set(mKey, drillObj);
    if (tKey) existingByKey.set(tKey, drillObj);
    changed = true;
  });
  return changed;
}

export interface MigrateTechnicalVideosContext {
  getVideoLibrary: () => VideoRecord[];
  setVideoLibrary: (next: VideoRecord[]) => void;
  drillLibrary: Array<DrillRecord & Record<string, any>>;
  persistNow?: boolean;
}

export function migrateTechnicalVideosToDrillsTask(ctx: MigrateTechnicalVideosContext): boolean {
  const { getVideoLibrary, setVideoLibrary, drillLibrary, persistNow = false } = ctx;
  const currentVideos = getVideoLibrary();
  const toMove: VideoRecord[] = [];
  const keptVideos: VideoRecord[] = [];

  (Array.isArray(currentVideos) ? currentVideos : []).forEach(v => {
    if (isTechnicalVideoEntry(v)) {
      toMove.push(v);
    } else if (v) {
      keptVideos.push(v);
    }
  });

  const drillsChanged = mergeMigratedDrillsIntoDrillLibrary(
    [...toMove, ...SEED_TECHNICAL_VIMEO_DRILLS],
    drillLibrary
  );
  const videosChanged = toMove.length > 0;
  if (videosChanged) {
    setVideoLibrary(keptVideos);
  }
  if (persistNow && (drillsChanged || videosChanged)) {
    try {
      localStorage.setItem('afc_drills_shared', JSON.stringify(drillLibrary));
      localStorage.setItem('afc_videos_shared', JSON.stringify(getVideoLibrary()));
    } catch {
      // ignore storage quota errors
    }
  }
  return drillsChanged || videosChanged;
}
