import {
  getDrillMediaDriveConfig,
  setDrillMediaDriveFolderUrl
} from '../../core/drillMediaResolver.ts';
import {
  connectGoogleDriveAccount,
  disconnectGoogleDriveAccount,
  hasDriveAccessToken
} from '../../core/driveOAuthClient.ts';
import { createDebouncedScheduler } from '../../core/perf.ts';

export interface DrillsAndVideosDomContext {
  getIsClubAdmin: () => boolean;
  getCurrentUserRole?: () => string;
  openAdminDrillMetadataModal: (drillItem?: any) => void;
  setDrillVisibleLimit: (limit: number) => void;
  setVideoVisibleLimit: (limit: number) => void;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderInBuilderDrillDrawerList?: () => void;
  renderSessionParts?: () => void;
  syncDrillsFromDriveFolder?: (folderUrlOrId?: string, accessToken?: string) => Promise<any>;
  syncLocalDrillMediaFiles?: () => Promise<any>;
  uploadDrillMediaFiles?: (fileList: File[] | FileList) => Promise<{
    ok: boolean;
    saved: any[];
    localFiles: any[];
    error?: string;
  }>;
  cacheOfflineSidelineAssets?: () => Promise<any>;
  persistCurrentTeamState?: (opts?: { immediate?: boolean }) => Promise<void>;
  teardownActiveVimeoPlayer: () => void;
  openCreatorDrillsPage: (creatorName: string, creatorUrl: string) => void;
  renderSettingsPanel?: () => void;
  showToast: (msg: string) => void;
}

export function initDrillsAndVideosDomHandlers(ctx: DrillsAndVideosDomContext): {
  closeVideoPlayer: () => void;
  closeDiagramLightbox: () => void;
} {
  const adminAddNewDrillBtn = document.getElementById('adminAddNewDrillBtn');
  if (adminAddNewDrillBtn) {
    adminAddNewDrillBtn.onclick = () => {
      const role = typeof ctx.getCurrentUserRole === 'function' ? ctx.getCurrentUserRole() : '';
      if (!ctx.getIsClubAdmin() && role !== 'Head Coach') {
        return ctx.showToast('Only Club Admins and Head Coaches can add new drills.');
      }
      ctx.openAdminDrillMetadataModal(null);
    };
  }

  const syncDriveBtn = document.getElementById('syncDriveFolderNowBtn') as HTMLButtonElement | null;
  const connectDriveBtn = document.getElementById('connectGoogleDriveBtn') as HTMLButtonElement | null;
  const connectDriveAdminBtn = document.getElementById('connectGoogleDriveAdminBtn') as HTMLButtonElement | null;
  const driveUrlInput = document.getElementById('driveFolderUrlInput') as HTMLInputElement | null;
  if (driveUrlInput) {
    driveUrlInput.value = getDrillMediaDriveConfig().folderUrl;
  }

  const runDriveSyncWithOptionalToken = async (accessToken?: string) => {
    const rawFolderVal = driveUrlInput ? driveUrlInput.value.trim() : getDrillMediaDriveConfig().folderUrl;
    const res = setDrillMediaDriveFolderUrl(rawFolderVal);
    if (!res.ok) {
      ctx.showToast(res.error || 'Enter a valid Google Drive folder URL.');
      return null;
    }
    if (driveUrlInput) driveUrlInput.value = res.config.folderUrl;
    const idx = ctx.syncDrillsFromDriveFolder
      ? await ctx.syncDrillsFromDriveFolder(res.config.folderUrl, accessToken)
      : null;
    if (ctx.persistCurrentTeamState) void ctx.persistCurrentTeamState({ immediate: true });
    ctx.renderDrillLibrary();
    if (typeof ctx.renderInBuilderDrillDrawerList === 'function') ctx.renderInBuilderDrillDrawerList();
    if (typeof ctx.renderSessionParts === 'function') ctx.renderSessionParts();
    if (typeof ctx.renderSettingsPanel === 'function') ctx.renderSettingsPanel();
    if (typeof ctx.cacheOfflineSidelineAssets === 'function') void ctx.cacheOfflineSidelineAssets();
    if (idx && idx.accessState === 'ok') {
      ctx.showToast('Synced ' + idx.files.length + ' Drive GIFs/images.');
    } else if (idx && idx.accessState === 'private') {
      ctx.showToast(idx.errorMessage || 'Drive folder is private — click "Connect Google Drive" or share with "Anyone with the link".');
    } else {
      ctx.showToast((idx && idx.errorMessage) || 'Drive folder saved; using cached GIF index.');
    }
    return idx;
  };

  if (syncDriveBtn && driveUrlInput) {
    syncDriveBtn.onclick = async () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Only Club Admins can configure Google Drive sync.');
      syncDriveBtn.disabled = true;
      syncDriveBtn.textContent = 'Syncing Drive...';
      try {
        await runDriveSyncWithOptionalToken();
      } finally {
        syncDriveBtn.disabled = false;
        syncDriveBtn.textContent = 'Sync Drive GIFs Now';
      }
    };
  }

  const handleConnectDriveClick = async (triggerBtn?: HTMLButtonElement | null) => {
    if (!ctx.getIsClubAdmin()) return ctx.showToast('Only Club Admins can connect Google Drive.');
    if (triggerBtn) triggerBtn.disabled = true;
    const labelEl = document.getElementById('connectGoogleDriveBtnLabel') || triggerBtn?.querySelector('span') || null;
    const prevText = labelEl ? labelEl.textContent : 'Connect Google Drive';
    if (labelEl) labelEl.textContent = 'Connecting Drive...';
    try {
      const authRes = await connectGoogleDriveAccount();
      if (!authRes.ok) {
        if (authRes.error && !/closed before finishing/i.test(authRes.error)) {
          ctx.showToast(authRes.error);
        }
        return;
      }
      ctx.showToast('Google Drive connected' + (authRes.email ? ' (' + authRes.email + ')' : '') + ' — syncing folder...');
      await runDriveSyncWithOptionalToken();
    } catch (err: any) {
      const msg = err && err.message ? String(err.message) : 'Google Drive connection cancelled.';
      if (!/popup-closed-by-user/i.test(msg)) {
        ctx.showToast(msg);
      }
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
      if (labelEl && labelEl.textContent === 'Connecting Drive...') {
        labelEl.textContent = hasDriveAccessToken() ? 'Drive Connected' : (prevText || 'Connect Google Drive');
      }
      ctx.renderDrillLibrary();
      if (typeof ctx.renderSettingsPanel === 'function') ctx.renderSettingsPanel();
    }
  };

  if (connectDriveBtn) {
    connectDriveBtn.onclick = () => void handleConnectDriveClick(connectDriveBtn);
  }
  if (connectDriveAdminBtn) {
    connectDriveAdminBtn.onclick = () => {
      if (hasDriveAccessToken() && driveUrlInput && driveUrlInput.value.trim() !== getDrillMediaDriveConfig().folderUrl) {
        void handleConnectDriveClick(connectDriveAdminBtn);
      } else {
        void handleConnectDriveClick(connectDriveAdminBtn);
      }
    };
  }
  void disconnectGoogleDriveAccount;

  const zipInput = document.getElementById('drillZipFileInput') as HTMLInputElement | null;
  const folderInput = document.getElementById('drillFolderFileInput') as HTMLInputElement | null;
  const multiInput = document.getElementById('drillMultiFilesInput') as HTMLInputElement | null;
  const uploadZipBtn = document.getElementById('uploadDrillZipBtn') as HTMLButtonElement | null;
  const uploadFolderBtn = document.getElementById('uploadDrillFolderBtn') as HTMLButtonElement | null;
  const uploadFilesBtn = document.getElementById('uploadDrillFilesBtn') as HTMLButtonElement | null;
  const dropzone = document.getElementById('drillMediaDropzone');

  const handleSelectedDrillUpload = async (fileList: File[] | FileList | null | undefined) => {
    if (!ctx.getIsClubAdmin()) {
      ctx.showToast('Only Club Admins can upload drill media.');
      return;
    }
    if (!fileList || fileList.length === 0 || !ctx.uploadDrillMediaFiles) return;
    if (uploadZipBtn) uploadZipBtn.disabled = true;
    if (uploadFolderBtn) uploadFolderBtn.disabled = true;
    if (uploadFilesBtn) uploadFilesBtn.disabled = true;
    ctx.showToast('Uploading & processing drill media...');
    try {
      const res = await ctx.uploadDrillMediaFiles(fileList);
      if (ctx.persistCurrentTeamState) void ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderDrillLibrary();
      if (typeof ctx.renderSettingsPanel === 'function') ctx.renderSettingsPanel();
      if (res.ok) {
        ctx.showToast('Loaded ' + res.saved.length + ' drill GIF/image file(s)!');
      } else {
        ctx.showToast(res.error || 'No valid drill GIFs found in upload.');
      }
    } finally {
      if (uploadZipBtn) uploadZipBtn.disabled = false;
      if (uploadFolderBtn) uploadFolderBtn.disabled = false;
      if (uploadFilesBtn) uploadFilesBtn.disabled = false;
    }
  };

  if (uploadZipBtn && zipInput) {
    uploadZipBtn.onclick = () => {
      zipInput.value = '';
      zipInput.click();
    };
    zipInput.onchange = () => void handleSelectedDrillUpload(zipInput.files);
  }
  if (uploadFolderBtn && folderInput) {
    uploadFolderBtn.onclick = () => {
      folderInput.value = '';
      folderInput.click();
    };
    folderInput.onchange = () => void handleSelectedDrillUpload(folderInput.files);
  }
  if (uploadFilesBtn && multiInput) {
    uploadFilesBtn.onclick = () => {
      multiInput.value = '';
      multiInput.click();
    };
    multiInput.onchange = () => void handleSelectedDrillUpload(multiInput.files);
  }
  if (dropzone) {
    dropzone.addEventListener('dragover', e => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('drag-over');
    });
    dropzone.addEventListener('drop', e => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        void handleSelectedDrillUpload(files);
      }
    });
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
    customModalBackdrop.addEventListener('click', e => {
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

  document.addEventListener('click', e => {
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
