import { escapeHtml } from '../../shared/utils/text.ts';

const ALLOWED_VIDEO_CATEGORIES = [
  'Culture',
  'Strikers',
  'Attacking Mids',
  'Center Mids',
  'Center Backs',
  'Full Backs',
  'Goalkeeping'
];

export function renderVideoLibraryView(ctx: {
  userLibraryAccess: { drills: boolean; videos: boolean };
  videoLibrary: Array<Record<string, any>>;
  videoVisibleLimit: number;
  setVideoVisibleLimit: (val: number) => void;
  openVideoItemInModal: (item: Record<string, any>) => void;
  openVideoMetadataModal: (item: Record<string, any>) => void;
}): void {
  const grid = document.getElementById('videoLibraryGrid');
  const searchEl = document.getElementById('videoSearchInput') as HTMLInputElement | null;
  const catSel = document.getElementById('videoCategoryFilter') as HTMLSelectElement | null;
  const subSel = document.getElementById('videoSubCategoryFilter') as HTMLSelectElement | null;
  if (!grid) return;

  if (!ctx.userLibraryAccess.videos) {
    grid.innerHTML = '';
    return;
  }

  const selectedCat = catSel ? catSel.value : 'ALL';
  const selectedSub = subSel ? subSel.value : 'ALL';
  const query = (searchEl ? searchEl.value : '').trim().toLowerCase();

  const extraCats = Array.from(new Set(ctx.videoLibrary.map(v => v.category).filter(Boolean))).filter(
    c => !ALLOWED_VIDEO_CATEGORIES.some(ac => ac.toLowerCase() === String(c).toLowerCase())
  );
  const allCats = [...ALLOWED_VIDEO_CATEGORIES, ...extraCats];

  if (catSel) {
    catSel.innerHTML =
      '<option value="ALL">All Categories (' +
      ctx.videoLibrary.length +
      ')</option>' +
      allCats
        .map(c => {
          const count = ctx.videoLibrary.filter(v => (v.category || '').toLowerCase() === String(c).toLowerCase()).length;
          return (
            '<option value="' +
            escapeHtml(c) +
            '"' +
            (c === selectedCat ? ' selected' : '') +
            '>' +
            escapeHtml(c) +
            (count ? ' (' + count + ')' : '') +
            '</option>'
          );
        })
        .join('');
  }
  if (subSel) {
    const scopedVideos =
      selectedCat === 'ALL'
        ? ctx.videoLibrary
        : ctx.videoLibrary.filter(v => (v.category || '').toLowerCase() === selectedCat.toLowerCase());
    const subs = Array.from(new Set(scopedVideos.map(v => v.subCategory).filter(Boolean))).sort();
    subSel.innerHTML =
      '<option value="ALL">All Sub-Categories</option>' +
      subs.map(s => '<option value="' + escapeHtml(s) + '"' + (s === selectedSub ? ' selected' : '') + '>' + escapeHtml(s) + '</option>').join('');
  }

  const filtered = ctx.videoLibrary.filter(v => {
    if (selectedCat !== 'ALL' && (v.category || '').toLowerCase() !== selectedCat.toLowerCase()) return false;
    if (selectedSub !== 'ALL' && (v.subCategory || '') !== selectedSub) return false;
    if (!query) return true;
    return [v.title, v.category, v.subCategory, ...(Array.isArray(v.tags) ? v.tags : [])]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });

  const displayedVideos = filtered.slice(0, ctx.videoVisibleLimit);

  grid.innerHTML =
    filtered.length === 0
      ? '<div style="grid-column:1/-1;text-align:center;padding:28px;color:#64748b;font-size:0.86rem;">No videos match your filter.</div>'
      : displayedVideos
          .map((vid, idx) => {
            const tagsHtml = (Array.isArray(vid.tags) ? vid.tags : []).map((t: string) => '<span class="tag-chip">#' + escapeHtml(t) + '</span>').join('');
            return (
              '<div class="lib-card">' +
                '<div class="lib-card-body">' +
                  '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">' +
                    '<span class="badge badge-navy">' + escapeHtml(vid.category || 'General') + '</span>' +
                    (vid.subCategory ? '<span class="badge badge-amber">' + escapeHtml(vid.subCategory) + '</span>' : '') +
                  '</div>' +
                  '<h3 style="margin:4px 0 8px;font-size:0.94rem;font-weight:900;color:#0A2647;">' + escapeHtml(vid.title || 'Training Video') + '</h3>' +
                  (tagsHtml ? '<div>' + tagsHtml + '</div>' : '<div style="font-size:0.72rem;color:#94a3b8;">No tags yet</div>') +
                '</div>' +
                '<div class="lib-card-footer">' +
                  '<button type="button" class="btn btn-emerald btn-sm watch-lib-video-btn" data-vid-idx="' + idx + '">&#9654; Watch Video</button>' +
                  '<button type="button" class="btn btn-outline btn-sm edit-lib-video-tags-btn" data-vid-idx="' + idx + '">&#127991; Edit Tags &amp; Info</button>' +
                '</div>' +
              '</div>'
            );
          })
          .join('') +
        (filtered.length > displayedVideos.length
          ? '<div style="grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:12px;padding:12px 8px;">' +
              '<span style="font-size:0.78rem;font-weight:700;color:#64748b;">Showing ' + displayedVideos.length + ' of ' + filtered.length + ' videos</span>' +
              '<button type="button" id="showMoreVideosBtn" class="btn btn-outline btn-sm">Show 24 More</button>' +
            '</div>'
          : '');

  const showMoreVideosBtn = document.getElementById('showMoreVideosBtn');
  if (showMoreVideosBtn) {
    showMoreVideosBtn.onclick = () => {
      const nextLimit = ctx.videoVisibleLimit + 24;
      ctx.setVideoVisibleLimit(nextLimit);
      renderVideoLibraryView({ ...ctx, videoVisibleLimit: nextLimit });
    };
  }

  grid.querySelectorAll('.watch-lib-video-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const item = filtered[parseInt(btn.getAttribute('data-vid-idx') || '0', 10)];
      if (item) ctx.openVideoItemInModal(item);
    };
  });

  grid.querySelectorAll('.edit-lib-video-tags-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const item = filtered[parseInt(btn.getAttribute('data-vid-idx') || '0', 10)];
      if (item) ctx.openVideoMetadataModal(item);
    };
  });
}
