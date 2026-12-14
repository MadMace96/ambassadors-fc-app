export interface MobileDevicePreset {
  id: 'compact' | 'phone' | 'large' | 'tablet';
  label: string;
  width: number;
  height: number;
}

const DEVICE_PRESETS: MobileDevicePreset[] = [
  { id: 'compact', label: '360px', width: 360, height: 780 },
  { id: 'phone', label: '390px Phone', width: 390, height: 844 },
  { id: 'large', label: '430px Pro', width: 430, height: 932 },
  { id: 'tablet', label: '768px Tablet', width: 768, height: 1024 }
];

const OVERLAY_ID = 'mobilePreviewOverlay';
const FRAME_ID = 'mobilePreviewFrame';

export function isMobilePreviewFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search || '');
    return params.get('mobilePreview') === '1';
  } catch {
    return false;
  }
}

function getActiveContextParams(): { tab: string; team: string } {
  if (typeof document === 'undefined') return { tab: 'calendar', team: '' };
  const builderModal = document.getElementById('sessionBuilderModal');
  const isBuilderOpen = Boolean(builderModal && builderModal.classList.contains('open'));
  const activeTabBtn = document.querySelector('.nav-tab.active[data-tab]') as HTMLElement | null;
  const rawTab = isBuilderOpen ? 'builder' : (activeTabBtn?.getAttribute('data-tab') || 'calendar');
  const tab = rawTab === 'home' ? 'calendar' : rawTab;
  const topTeamSel = document.getElementById('topBarTeamSelect') as HTMLSelectElement | null;
  const fallbackTeamSel = document.getElementById('sessionTeamSelect') as HTMLSelectElement | null;
  const team = (topTeamSel?.value || fallbackTeamSel?.value || '').trim();
  return { tab, team };
}

function buildMobilePreviewUrl(): string {
  const url = new URL(window.location.href);
  url.hash = '';
  url.searchParams.set('mobilePreview', '1');
  const { tab, team } = getActiveContextParams();
  if (tab) url.searchParams.set('tab', tab);
  if (team) url.searchParams.set('team', team);
  return url.toString();
}

export function initMobilePreviewController(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  if (isMobilePreviewFrame()) {
    document.documentElement.classList.add('mobile-preview-frame');
    return;
  }

  let activePresetId: MobileDevicePreset['id'] = 'phone';
  let isLandscape = false;
  let preAutoLandscape: boolean | null = null;
  let resizeBound = false;

  const getPreset = () => DEVICE_PRESETS.find(p => p.id === activePresetId) || DEVICE_PRESETS[1];

  const getOrCreateOverlay = (): HTMLElement => {
    let overlay = document.getElementById(OVERLAY_ID);
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = 'mobile-preview-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Mobile Viewport Preview');

    const presetButtonsHtml = DEVICE_PRESETS.map(
      p =>
        '<button type="button" class="btn btn-sm mobile-preview-preset-btn' +
        (p.id === activePresetId ? ' active' : '') +
        '" data-device-preset="' +
        p.id +
        '">' +
        p.label +
        '</button>'
    ).join('');

    overlay.innerHTML =
      '<div class="mobile-preview-toolbar">' +
        '<div class="mobile-preview-title-group">' +
          '<span class="mobile-preview-title">Mobile Preview</span>' +
          '<span id="mobilePreviewDimsBadge" class="mobile-preview-dims-badge">390 &times; 844</span>' +
        '</div>' +
        '<div class="mobile-preview-controls">' +
          '<div class="mobile-preview-preset-group" role="group" aria-label="Device Viewport Width">' +
            presetButtonsHtml +
          '</div>' +
          '<button type="button" id="mobilePreviewRotateBtn" class="btn btn-sm mobile-preview-tool-btn" title="Toggle Portrait / Landscape">&#8635; Rotate</button>' +
          '<button type="button" id="mobilePreviewReloadBtn" class="btn btn-sm mobile-preview-tool-btn" title="Reload Mobile Frame">&#10227; Reload</button>' +
          '<button type="button" id="mobilePreviewCloseBtn" class="btn btn-sm mobile-preview-close-btn">Exit Mobile View</button>' +
        '</div>' +
      '</div>' +
      '<div id="mobilePreviewStage" class="mobile-preview-stage">' +
        '<div id="mobilePreviewScaleBox" class="mobile-preview-scale-box">' +
          '<div id="mobilePreviewBezel" class="mobile-preview-bezel">' +
            '<div class="mobile-preview-bezel-bar"><span class="mobile-preview-bezel-notch"></span></div>' +
            '<iframe id="' +
            FRAME_ID +
            '" class="mobile-preview-iframe" title="Ambassadors FC Mobile Preview"></iframe>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(overlay);

    overlay.addEventListener('click', e => {
      if (e.target === overlay || e.target === document.getElementById('mobilePreviewStage')) {
        closeOverlay();
      }
    });

    overlay.querySelectorAll<HTMLButtonElement>('[data-device-preset]').forEach(btn => {
      btn.onclick = () => {
        const nextId = btn.getAttribute('data-device-preset') as MobileDevicePreset['id'];
        if (nextId && DEVICE_PRESETS.some(p => p.id === nextId)) {
          activePresetId = nextId;
          syncLayout();
        }
      };
    });

    const rotateBtn = document.getElementById('mobilePreviewRotateBtn');
    if (rotateBtn) {
      rotateBtn.onclick = () => {
        preAutoLandscape = null;
        isLandscape = !isLandscape;
        syncLayout();
      };
    }

    const reloadBtn = document.getElementById('mobilePreviewReloadBtn');
    if (reloadBtn) {
      reloadBtn.onclick = () => {
        const iframe = document.getElementById(FRAME_ID) as HTMLIFrameElement | null;
        if (iframe) iframe.src = buildMobilePreviewUrl();
      };
    }

    const closeBtn = document.getElementById('mobilePreviewCloseBtn');
    if (closeBtn) closeBtn.onclick = closeOverlay;

    return overlay;
  };

  const syncLayout = () => {
    const overlay = document.getElementById(OVERLAY_ID);
    const stage = document.getElementById('mobilePreviewStage');
    const scaleBox = document.getElementById('mobilePreviewScaleBox');
    const bezel = document.getElementById('mobilePreviewBezel');
    const iframe = document.getElementById(FRAME_ID) as HTMLIFrameElement | null;
    const dimsBadge = document.getElementById('mobilePreviewDimsBadge');
    const rotateBtn = document.getElementById('mobilePreviewRotateBtn');
    if (!overlay || !stage || !scaleBox || !bezel || !iframe) return;

    const preset = getPreset();
    const viewW = isLandscape ? preset.height : preset.width;
    const viewH = isLandscape ? preset.width : preset.height;

    overlay.querySelectorAll<HTMLButtonElement>('[data-device-preset]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-device-preset') === preset.id);
    });
    if (rotateBtn) {
      rotateBtn.textContent = isLandscape ? '↻ Portrait' : '↻ Rotate';
    }

    iframe.style.width = viewW + 'px';
    iframe.style.height = viewH + 'px';

    const bezelChromeW = 24;
    const bezelChromeH = 44;
    const outerW = viewW + bezelChromeW;
    const outerH = viewH + bezelChromeH;

    const availW = Math.max(240, stage.clientWidth - 28);
    const availH = Math.max(240, stage.clientHeight - 24);
    const scale = Math.min(1, availW / outerW, availH / outerH);

    bezel.style.width = outerW + 'px';
    bezel.style.height = outerH + 'px';
    bezel.style.transform = scale < 0.995 ? 'scale(' + scale.toFixed(4) + ')' : 'none';
    scaleBox.style.width = Math.round(outerW * scale) + 'px';
    scaleBox.style.height = Math.round(outerH * scale) + 'px';

    if (dimsBadge) {
      const pct = Math.round(scale * 100);
      dimsBadge.textContent =
        viewW + ' × ' + viewH + ' px' + (pct < 100 ? ' (' + pct + '% fit)' : '');
    }
  };

  const handleEscapeKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      const overlay = document.getElementById(OVERLAY_ID);
      if (overlay && overlay.classList.contains('open')) {
        e.stopPropagation();
        closeOverlay();
      }
    }
  };

  const openOverlay = () => {
    const overlay = getOrCreateOverlay();
    overlay.classList.add('open');
    document.body.classList.add('mobile-preview-open');
    const iframe = document.getElementById(FRAME_ID) as HTMLIFrameElement | null;
    if (iframe) {
      iframe.src = buildMobilePreviewUrl();
    }
    requestAnimationFrame(() => syncLayout());
    if (!resizeBound) {
      resizeBound = true;
      window.addEventListener('resize', syncLayout);
      window.addEventListener('keydown', handleEscapeKey, true);
    }
  };

  const closeOverlay = () => {
    const overlay = document.getElementById(OVERLAY_ID);
    const iframe = document.getElementById(FRAME_ID) as HTMLIFrameElement | null;
    if (overlay) overlay.classList.remove('open');
    document.body.classList.remove('mobile-preview-open');
    if (iframe) iframe.src = 'about:blank';
  };

  window.addEventListener('message', e => {
    if (!e.data || e.data.type !== 'afc:mobile-preview-orientation') return;
    const frameEl = document.getElementById(FRAME_ID) as HTMLIFrameElement | null;
    const fromPreviewFrame = Boolean(frameEl && e.source === frameEl.contentWindow);
    if (!fromPreviewFrame && e.origin !== window.location.origin) return;
    if (e.data.orientation === 'landscape') {
      if (preAutoLandscape === null) preAutoLandscape = isLandscape;
      if (!isLandscape) {
        isLandscape = true;
        syncLayout();
      }
    } else if (e.data.orientation === 'restore') {
      if (preAutoLandscape !== null) {
        const target = preAutoLandscape;
        preAutoLandscape = null;
        if (isLandscape !== target) {
          isLandscape = target;
          syncLayout();
        }
      }
    } else if (e.data.orientation === 'portrait') {
      preAutoLandscape = null;
      if (isLandscape) {
        isLandscape = false;
        syncLayout();
      }
    }
  });

  const topBarBtn = document.getElementById('topBarMobilePreviewBtn');
  if (topBarBtn) topBarBtn.onclick = openOverlay;

  const settingsBtn = document.getElementById('openMobilePreviewFromSettingsBtn');
  if (settingsBtn) settingsBtn.onclick = openOverlay;
}
