import {
  getDrillMediaDriveConfig,
  setDrillMediaDriveFolderUrl
} from '../../core/drillMediaResolver.ts';
import { connectGoogleDriveAccount } from '../../core/driveOAuthClient.ts';
import { createDebouncedScheduler } from '../../core/perf.ts';

export interface DrillsAndVideosDomContext {
  getIsClubAdmin: () => boolean;
  openAdminDrillMetadataModal: (drillItem?: any) => void;
  setDrillVisibleLimit: (limit: number) => void;
  setVideoVisibleLimit: (limit: number) => void;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderInBuilderDrillDrawerList?: () => void;
  renderSessionParts?: () => void;
  syncDrillsFromDriveFolder?: (folderUrlOrId?: string) => Promise<any>;
  cacheOfflineSidelineAssets?: () => Promise<any>;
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
  const connectDriveAdminBtn = document.getElementById('connectGoogleDriveAdminBtn') as HTMLButtonElement | null;
  const connectDriveBannerBtn = document.getElementById('drillLibConnectDriveBtn') as HTMLButtonElement | null;

  const handleConnectGoogleDriveClick = async (triggerBtn: HTMLButtonElement | null) => {
    const labelSpan = triggerBtn?.querySelector('span');
    const prevLabel = labelSpan ? labelSpan.textContent : '';
    if (triggerBtn) triggerBtn.disabled = true;
    if (labelSpan) labelSpan.textContent = 'Connecting...';
    try {
      const authRes = await connectGoogleDriveAccount();
      if (!authRes.ok) {
        ctx.showToast(authRes.error || 'Could not connect Google Drive.');
        return;
      }
      if (ctx.getIsClubAdmin() && driveUrlInput && driveUrlInput.value.trim()) {
        setDrillMediaDriveFolderUrl(driveUrlInput.value.trim());
      }
      const idx = ctx.syncDrillsFromDriveFolder ? await ctx.syncDrillsFromDriveFolder() : null;
      if (ctx.persistCurrentTeamState) void ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderDrillLibrary();
      if (typeof ctx.renderInBuilderDrillDrawerList === 'function') ctx.renderInBuilderDrillDrawerList();
      if (typeof ctx.renderSessionParts === 'function') ctx.renderSessionParts();
      if (typeof ctx.cacheOfflineSidelineAssets === 'function') void ctx.cacheOfflineSidelineAssets();
      if (idx && idx.accessState === 'ok') {
        ctx.showToast('Google Drive connected — loaded ' + idx.files.length + ' GIFs.');
      } else if (idx && idx.accessState === 'private') {
        ctx.showToast('Connected' + (authRes.email ? ' (' + authRes.email + ')' : '') + ', but that folder is not shared with this Google account.');
      } else {
        ctx.showToast('Google Drive connected' + (authRes.email ? ' as ' + authRes.email : '') + '.');
      }
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
      if (labelSpan && prevLabel) labelSpan.textContent = prevLabel;
      ctx.renderDrillLibrary();
    }
  };

  if (connectDriveAdminBtn) {
    connectDriveAdminBtn.onclick = () => {
      void handleConnectGoogleDriveClick(connectDriveAdminBtn);
    };
  }
  if (connectDriveBannerBtn) {
    connectDriveBannerBtn.onclick = () => {
      void handleConnectGoogleDriveClick(connectDriveBannerBtn);
    };
  }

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
        if (typeof ctx.renderInBuilderDrillDrawerList === 'function') ctx.renderInBuilderDrillDrawerList();
        if (typeof ctx.renderSessionParts === 'function') ctx.renderSessionParts();
        if (typeof ctx.cacheOfflineSidelineAssets === 'function') void ctx.cacheOfflineSidelineAssets();
        if (idx && idx.accessState === 'ok') {
          ctx.showToast('Synced ' + idx.files.length + ' Drive GIFs/images.');
        } else if (idx && idx.accessState === 'private') {
          ctx.showToast(idx.errorMessage || 'Folder is private — click "Connect Google Drive" or share with "Anyone with the link".');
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
  const drillMedia = document.getElementById('drillMediaFilter') as HTMLSelectElement | null;
  if (drillSearch) {
    const scheduleDrillSearch = createDebouncedScheduler(() => {
      ctx.setDrillVisibleLimit(24);
      ctx.renderDrillLibrary();
    }, 150);
    drillSearch.oninput = () => scheduleDrillSearch.schedule();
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
  if (drillMedia) {
    drillMedia.onchange = () => {
      ctx.setDrillVisibleLimit(24);
      ctx.renderDrillLibrary();
    };
  }

  const vidSearch = document.getElementById('videoSearchInput') as HTMLInputElement | null;
  const vidCat = document.getElementById('videoCategoryFilter') as HTMLSelectElement | null;
  const vidSub = document.getElementById('videoSubCategoryFilter') as HTMLSelectElement | null;
  if (vidSearch) {
    const scheduleVidSearch = createDebouncedScheduler(() => {
      ctx.setVideoVisibleLimit(24);
      ctx.renderVideoLibrary();
    }, 150);
    vidSearch.oninput = () => scheduleVidSearch.schedule();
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
