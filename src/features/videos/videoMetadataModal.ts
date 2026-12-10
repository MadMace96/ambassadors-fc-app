import type { ClubTaxonomyConfig, VideoRecord } from '../../shared/contracts.ts';
import { populateTaxonomyDatalists } from '../governance/clubTaxonomy.ts';

export interface VideoMetadataModalDeps {
  getTaxonomySources?: () => {
    clubTaxonomy?: ClubTaxonomyConfig;
    drillLibrary?: Array<Record<string, any>>;
    videoLibrary?: Array<Record<string, any>>;
  };
  onTaxonomyEntriesUsed?: (entry: { category?: string; subCategory?: string; tags?: string[] }) => void;
  persistCurrentTeamState: () => void | Promise<void>;
  renderVideoLibrary: () => void;
  renderInBuilderVideoPickerList: () => void;
  showToast: (msg: string) => void;
}

export function openVideoMetadataModalView(
  vidItem: (VideoRecord & Record<string, any>) | null | undefined,
  deps: VideoMetadataModalDeps
): void {
  const modal = document.getElementById('customModalBackdrop');
  const titleEl = document.getElementById('modalTitle');
  const msgEl = document.getElementById('modalMessage');
  const inputWrap = document.getElementById('modalInputWrap');
  const videoWrap = document.getElementById('modalVideoEditWrap');
  const vTitle = document.getElementById('modalVideoTitleInput') as HTMLInputElement | null;
  const vCat = document.getElementById('modalVideoCategoryInput') as HTMLInputElement | null;
  const vSub = document.getElementById('modalVideoSubCategoryInput') as HTMLInputElement | null;
  const vTags = document.getElementById('modalVideoTagsInput') as HTMLInputElement | null;
  const vAudio = document.getElementById('modalVideoDefaultAudioSelect') as HTMLSelectElement | null;
  const confirmBtn = document.getElementById('modalConfirmBtn') as HTMLButtonElement | null;
  const cancelBtn = document.getElementById('modalCancelBtn') as HTMLButtonElement | null;
  if (!modal || !videoWrap || !vidItem || !titleEl || !msgEl || !inputWrap || !vTitle || !vCat || !vSub || !vTags || !confirmBtn || !cancelBtn) {
    return;
  }

  if (typeof deps.getTaxonomySources === 'function') {
    const src = deps.getTaxonomySources();
    populateTaxonomyDatalists(src.clubTaxonomy || null, src.drillLibrary || [], src.videoLibrary || []);
  }

  titleEl.textContent = 'Edit Video Info & Tags';
  msgEl.textContent = 'Update the category, sub-category, #tags, or default playback audio for this training video.';
  const detailsEl = document.getElementById('modalDetailsBox');
  if (detailsEl) {
    detailsEl.style.display = 'none';
    detailsEl.innerHTML = '';
  }
  inputWrap.style.display = 'none';
  videoWrap.style.display = 'block';

  vTitle.value = vidItem.title || '';
  vCat.value = vidItem.category || 'General';
  vSub.value = vidItem.subCategory || '';
  vTags.value = Array.isArray(vidItem.tags) ? vidItem.tags.join(', ') : '';
  if (vAudio) vAudio.value = vidItem.defaultMuted === false ? 'audio' : 'muted';
  confirmBtn.className = 'btn btn-primary btn-sm';
  confirmBtn.textContent = 'Save Changes';
  cancelBtn.textContent = 'Cancel';
  modal.classList.add('open');

  cancelBtn.onclick = () => {
    videoWrap.style.display = 'none';
    modal.classList.remove('open');
  };
  confirmBtn.onclick = () => {
    vidItem.title = vTitle.value.trim() || vidItem.title;
    vidItem.category = vCat.value.trim() || 'General';
    vidItem.subCategory = vSub.value.trim();
    vidItem.tags = vTags.value
      .split(',')
      .map(t => t.trim().replace(/^#/, ''))
      .filter(Boolean);
    vidItem.defaultMuted = vAudio ? vAudio.value !== 'audio' : true;
    vidItem.customEdited = true;
    vidItem.updatedAt = Date.now();
    if (typeof deps.onTaxonomyEntriesUsed === 'function') {
      deps.onTaxonomyEntriesUsed({
        category: vidItem.category,
        subCategory: vidItem.subCategory,
        tags: vidItem.tags
      });
    }
    videoWrap.style.display = 'none';
    modal.classList.remove('open');
    deps.persistCurrentTeamState();
    deps.renderVideoLibrary();
    deps.renderInBuilderVideoPickerList();
    deps.showToast('Saved video info & playback settings!');
  };
}
