import {
  getDrillMediaDriveConfig,
  setDrillMediaDriveFolderUrl
} from '../../core/drillMediaResolver.ts';

export interface DrillsAndVideosDomContext {
  getIsClubAdmin: () => boolean;
  openAdminDrillMetadataModal: (drillItem?: any) => void;
  setDrillVisibleLimit: (limit: number) => void;
  setVideoVisibleLimit: (limit: number) => void;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  syncDrillsFromDriveFolder?: (folderUrlOrId?: string) => Promise<any>;
  persistCurrentTeamState?: (opts?: { immediate?: boolean }) => Promise<void>;
  teardownActiveVimeoPlayer: () => void;
  openCreatorDrillsPage: (creatorName: string, creatorUrl: string) => void;
  showToast: (msg: string) => void;
}

export function initDrillsAndVideosDomHandlers(ctx: DrillsAndVideosDomContext): {
  closeVideoPlayer: () => void;
  closeDiagramLightbox: () => void;
} {
  const adminAddNewDrillBtn = document.getElementById('adminAddNewDrillBtn');
  if (adminAddNewDrillBtn) {
    adminAddNewDrillBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Only Club Admins can add new drills.');
      ctx.openAdminDrillMetadataModal(null);
    };
  }

  const syncDriveBtn = document.getElementById('syncDriveFolderNowBtn') as HTMLButtonElement | null;
  const driveUrlInput = document.getElementById('driveFolderUrlInput') as HTMLInputElement | null;
  if (driveUrlInput) {
    driveUrlInput.value = getDrillMediaDriveConfig().folderUrl;
  }
  if (syncDriveBtn && driveUrlInput) {
    syncDriveBtn.onclick = async () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Only Club Admins can configure Google Drive sync.');
      const res = setDrillMediaDriveFolderUrl(driveUrlInput.value.trim());
      if (!res.ok) {
        ctx.showToast(res.error || 'Enter a valid Google Drive folder URL.');
        return;
      }
      driveUrlInput.value = res.config.folderUrl;
      syncDriveBtn.disabled = true;
      syncDriveBtn.textContent = 'Syncing Drive...';
      try {
        const idx = ctx.syncDrillsFromDriveFolder ? await ctx.syncDrillsFromDriveFolder(res.config.folderUrl) : null;
        if (ctx.persistCurrentTeamState) void ctx.persistCurrentTeamState({ immediate: true });
        ctx.renderDrillLibrary();
        if (idx && idx.accessState === 'ok') {
          ctx.showToast('Synced ' + idx.files.length + ' Drive GIFs/images.');
        } else if (idx && idx.accessState === 'private') {
          ctx.showToast(idx.errorMessage || 'Drive folder is private — share with "Anyone with the link" (Viewer).');
        } else {
          ctx.showToast((idx && idx.errorMessage) || 'Drive folder saved; using cached GIF index.');
        }
      } finally {
        syncDriveBtn.disabled = false;
        syncDriveBtn.textContent = 'Sync Drive GIFs Now';
      }
    };
  }

  const drillSearch = document.getElementById('drillSearchInput') as HTMLInputElement | null;
  const drillCat = document.getElementById('drillCategoryFilter') as HTMLSelectElement | null;
  const drillSubCat = document.getElementById('drillSubCategoryFilter') as HTMLSelectElement | null;
  const drillTag = document.getElementById('drillTagFilter') as HTMLSelectElement | null;
  if (drillSearch) {
    drillSearch.oninput = () => {
      ctx.setDrillVisibleLimit(24);
      ctx.renderDrillLibrary();
    };
  }
  if (drillCat) {
    drillCat.onchange = () => {
      ctx.setDrillVisibleLimit(24);
      if (drillSubCat) drillSubCat.value = 'ALL';
      if (drillTag) drillTag.value = 'ALL';
      ctx.renderDrillLibrary();
    };
  }
  if (drillSubCat) {
    drillSubCat.onchange = () => {
      ctx.setDrillVisibleLimit(24);
      if (drillTag) drillTag.value = 'ALL';
      ctx.renderDrillLibrary();
    };
  }
  if (drillTag) {
    drillTag.onchange = () => {
      ctx.setDrillVisibleLimit(24);
      ctx.renderDrillLibrary();
    };
  }

  const vidSearch = document.getElementById('videoSearchInput') as HTMLInputElement | null;
  const vidCat = document.getElementById('videoCategoryFilter') as HTMLSelectElement | null;
  const vidSub = document.getElementById('videoSubCategoryFilter') as HTMLSelectElement | null;
  if (vidSearch) {
    vidSearch.oninput = () => {
      ctx.setVideoVisibleLimit(24);
      ctx.renderVideoLibrary();
    };
  }
  if (vidCat) {
    vidCat.onchange = () => {
      ctx.setVideoVisibleLimit(24);
      if (vidSub) vidSub.value = 'ALL';
      ctx.renderVideoLibrary();
    };
  }
  if (vidSub) {
    vidSub.onchange = () => {
      ctx.setVideoVisibleLimit(24);
      ctx.renderVideoLibrary();
    };
  }

  const closeVidBtn = document.getElementById('closeEmbeddedVideoBtn');
  const doneVidBtn = document.getElementById('doneEmbeddedVideoBtn');
  const vidModal = document.getElementById('embeddedVideoModal');
  const closeVideoPlayer = () => {
    ctx.teardownActiveVimeoPlayer();
    const stage = document.getElementById('embeddedVideoStage');
    if (stage) stage.innerHTML = '';
    if (vidModal) vidModal.classList.remove('open');
  };
  if (closeVidBtn) closeVidBtn.onclick = closeVideoPlayer;
  if (doneVidBtn) doneVidBtn.onclick = closeVideoPlayer;

  const customModalBackdrop = document.getElementById('customModalBackdrop');
  if (customModalBackdrop) {
    customModalBackdrop.addEventListener('click', (e) => {
      if (e.target === customModalBackdrop) customModalBackdrop.classList.remove('open');
    });
  }

  const closeDiagBtn = document.getElementById('closeEnlargedDiagramBtn');
  const doneDiagBtn = document.getElementById('doneEnlargedDiagramBtn');
  const diagModal = document.getElementById('enlargedDiagramModal');
  const closeDiagramLightbox = () => {
    if (diagModal) diagModal.classList.remove('open');
  };
  if (closeDiagBtn) closeDiagBtn.onclick = closeDiagramLightbox;
  if (doneDiagBtn) doneDiagBtn.onclick = closeDiagramLightbox;

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    const creatorBtn = target && target.closest ? target.closest('.open-creator-page-btn') : null;
    if (!creatorBtn) return;
    e.preventDefault();
    e.stopPropagation();
    ctx.openCreatorDrillsPage(
      creatorBtn.getAttribute('data-creator-name') || '',
      creatorBtn.getAttribute('data-creator-url') || ''
    );
  });

  return {
    closeVideoPlayer,
    closeDiagramLightbox
  };
}
