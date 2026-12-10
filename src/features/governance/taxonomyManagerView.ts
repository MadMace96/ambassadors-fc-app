import type { ClubTaxonomyConfig, TaxonomySectionKey } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import {
  addClubTaxonomyItem,
  buildTaxonomyAuditList,
  normalizeTaxonomyLabel,
  removeClubTaxonomyItem,
  renameClubTaxonomyItem
} from './clubTaxonomy.ts';

export interface DeveloperTaxonomyViewContext {
  isClubAdmin: boolean;
  clubTaxonomy: ClubTaxonomyConfig;
  drillLibrary: Array<Record<string, any>>;
  videoLibrary: Array<Record<string, any>>;
  recentDrillTags: string[];
  saveGovernanceLocalStores: () => void;
  persistCurrentTeamState: (opts?: { immediate?: boolean }) => unknown;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderSessionParts?: () => void;
  openCustomConfirmModal?: (opts: any) => void;
  showToast: (msg: string) => void;
}

let activeTaxonomySection: TaxonomySectionKey = 'categories';
let taxonomySearchQuery = '';
let editingItemKey = '';

const SECTION_LABELS: Record<TaxonomySectionKey, { singular: string; plural: string; placeholder: string }> = {
  categories: {
    singular: 'Category',
    plural: 'Categories',
    placeholder: 'Add new category (e.g. Set Pieces)...'
  },
  subCategories: {
    singular: 'Subcategory',
    plural: 'Subcategories',
    placeholder: 'Add new subcategory (e.g. Triangle Passing)...'
  },
  tags: {
    singular: 'Tag',
    plural: 'Tags',
    placeholder: 'Add new #tag (e.g. weak-foot)...'
  }
};

export function renderDeveloperTaxonomyManagerView(ctx: DeveloperTaxonomyViewContext): void {
  const card = document.getElementById('developerTaxonomySettingsCard');
  if (!card) return;
  card.style.display = ctx.isClubAdmin ? 'block' : 'none';
  if (!ctx.isClubAdmin) return;

  const catAudit = buildTaxonomyAuditList('categories', ctx.clubTaxonomy, ctx.drillLibrary, ctx.videoLibrary);
  const subAudit = buildTaxonomyAuditList('subCategories', ctx.clubTaxonomy, ctx.drillLibrary, ctx.videoLibrary);
  const tagAudit = buildTaxonomyAuditList('tags', ctx.clubTaxonomy, ctx.drillLibrary, ctx.videoLibrary);

  const summaryBadge = document.getElementById('devTaxonomySummaryBadge');
  if (summaryBadge) {
    summaryBadge.textContent =
      catAudit.length +
      ' Categories • ' +
      subAudit.length +
      ' Subcategories • ' +
      tagAudit.length +
      ' Tags';
  }

  const tabsWrap = document.getElementById('devTaxonomyTabsRow');
  if (tabsWrap) {
    const sections: Array<{ key: TaxonomySectionKey; label: string; count: number }> = [
      { key: 'categories', label: 'Categories', count: catAudit.length },
      { key: 'subCategories', label: 'Subcategories', count: subAudit.length },
      { key: 'tags', label: 'Tags', count: tagAudit.length }
    ];
    tabsWrap.innerHTML = sections
      .map(
        s =>
          '<button type="button" class="btn btn-sm ' +
          (activeTaxonomySection === s.key ? 'btn-primary' : 'btn-outline') +
          ' dev-tax-tab-btn" data-tax-section="' +
          s.key +
          '">' +
          escapeHtml(s.label) +
          ' <span class="dev-tax-tab-count">' +
          s.count +
          '</span></button>'
      )
      .join('');
    tabsWrap.querySelectorAll('.dev-tax-tab-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const nextSec = btn.getAttribute('data-tax-section') as TaxonomySectionKey;
        if (nextSec && nextSec !== activeTaxonomySection) {
          activeTaxonomySection = nextSec;
          editingItemKey = '';
          renderDeveloperTaxonomyManagerView(ctx);
        }
      };
    });
  }

  const newInput = document.getElementById('devTaxonomyNewInput') as HTMLInputElement | null;
  const addBtn = document.getElementById('devTaxonomyAddBtn') as HTMLButtonElement | null;
  const searchInput = document.getElementById('devTaxonomySearchInput') as HTMLInputElement | null;
  const meta = SECTION_LABELS[activeTaxonomySection];

  if (newInput) newInput.placeholder = meta.placeholder;

  const commitAllAndRefresh = () => {
    ctx.saveGovernanceLocalStores();
    void ctx.persistCurrentTeamState({ immediate: true });
    ctx.renderDrillLibrary();
    ctx.renderVideoLibrary();
    if (typeof ctx.renderSessionParts === 'function') ctx.renderSessionParts();
    renderDeveloperTaxonomyManagerView(ctx);
  };

  const handleAdd = () => {
    if (!newInput) return;
    const raw = newInput.value.trim();
    if (!raw) {
      ctx.showToast('Enter a ' + meta.singular.toLowerCase() + ' name to add.');
      newInput.focus();
      return;
    }
    const res = addClubTaxonomyItem(activeTaxonomySection, raw, ctx.clubTaxonomy);
    if (!res.ok) {
      ctx.showToast(res.error || 'Invalid name.');
      return;
    }
    newInput.value = '';
    if (!res.added) {
      ctx.showToast(meta.singular + ' "' + res.value + '" already exists.');
      return;
    }
    commitAllAndRefresh();
    ctx.showToast('Added ' + meta.singular.toLowerCase() + ' "' + res.value + '".');
  };

  if (addBtn) addBtn.onclick = handleAdd;
  if (newInput) {
    newInput.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAdd();
      }
    };
  }

  if (searchInput) {
    if (document.activeElement !== searchInput) searchInput.value = taxonomySearchQuery;
    searchInput.oninput = () => {
      taxonomySearchQuery = searchInput.value;
      renderListOnly();
    };
  }

  const listEl = document.getElementById('devTaxonomyListContainer');
  const activeAudit =
    activeTaxonomySection === 'categories'
      ? catAudit
      : activeTaxonomySection === 'subCategories'
        ? subAudit
        : tagAudit;

  const renderListOnly = () => {
    if (!listEl) return;
    const queryLower = taxonomySearchQuery.trim().toLowerCase().replace(/^#+/, '');
    const filtered = queryLower
      ? activeAudit.filter(item => item.name.toLowerCase().includes(queryLower))
      : activeAudit;

    if (filtered.length === 0) {
      listEl.innerHTML =
        '<div class="dev-tax-empty">' +
        (queryLower
          ? 'No ' + meta.plural.toLowerCase() + ' match "' + escapeHtml(taxonomySearchQuery.trim()) + '".'
          : 'No ' + meta.plural.toLowerCase() + ' added yet.') +
        '</div>';
      return;
    }

    listEl.innerHTML = filtered
      .map(item => {
        const itemKey = activeTaxonomySection + ':' + item.name.toLowerCase();
        const isEditing = editingItemKey === itemKey;
        const usageParts: string[] = [];
        if (item.drillCount > 0) usageParts.push(item.drillCount + (item.drillCount === 1 ? ' drill' : ' drills'));
        if (item.videoCount > 0) usageParts.push(item.videoCount + (item.videoCount === 1 ? ' video' : ' videos'));
        const usageLabel = usageParts.length > 0 ? usageParts.join(' · ') : 'Preset only (0 items)';
        const displayName = activeTaxonomySection === 'tags' ? '#' + item.name : item.name;

        if (isEditing) {
          return (
            '<div class="dev-tax-row is-editing">' +
              '<input type="text" class="input dev-tax-inline-input" data-tax-old="' +
              escapeHtml(item.name) +
              '" value="' +
              escapeHtml(item.name) +
              '" aria-label="Edit ' +
              escapeHtml(meta.singular) +
              '" />' +
              '<div class="dev-tax-row-actions">' +
                '<span class="dev-tax-usage-pill">' +
                escapeHtml(usageLabel) +
                '</span>' +
                '<button type="button" class="btn btn-emerald btn-sm dev-tax-save-btn" data-tax-old="' +
                escapeHtml(item.name) +
                '">Save</button>' +
                '<button type="button" class="btn btn-outline btn-sm dev-tax-cancel-btn">Cancel</button>' +
              '</div>' +
            '</div>'
          );
        }

        return (
          '<div class="dev-tax-row">' +
            '<div class="dev-tax-row-main">' +
              '<span class="dev-tax-name">' +
              escapeHtml(displayName) +
              '</span>' +
              '<span class="dev-tax-usage-pill">' +
              escapeHtml(usageLabel) +
              '</span>' +
            '</div>' +
            '<div class="dev-tax-row-actions">' +
              '<button type="button" class="btn btn-outline btn-sm dev-tax-edit-btn" data-tax-name="' +
              escapeHtml(item.name) +
              '">Edit</button>' +
              '<button type="button" class="btn btn-outline btn-sm dev-tax-delete-btn" data-tax-name="' +
              escapeHtml(item.name) +
              '" data-tax-count="' +
              item.totalCount +
              '" style="color:#dc2626;border-color:#fecaca;">Delete</button>' +
            '</div>' +
          '</div>'
        );
      })
      .join('');

    listEl.querySelectorAll('.dev-tax-edit-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const name = btn.getAttribute('data-tax-name') || '';
        editingItemKey = activeTaxonomySection + ':' + name.toLowerCase();
        renderListOnly();
        const inp = listEl.querySelector('.dev-tax-inline-input') as HTMLInputElement | null;
        if (inp) {
          inp.focus();
          inp.select();
        }
      };
    });

    listEl.querySelectorAll('.dev-tax-cancel-btn').forEach(node => {
      (node as HTMLButtonElement).onclick = () => {
        editingItemKey = '';
        renderListOnly();
      };
    });

    const saveInlineRename = (oldName: string, rawNext: string) => {
      const cleanNext = normalizeTaxonomyLabel(rawNext, activeTaxonomySection);
      if (!cleanNext) {
        ctx.showToast(meta.singular + ' name cannot be empty.');
        return;
      }
      if (cleanNext === oldName) {
        editingItemKey = '';
        renderListOnly();
        return;
      }
      const res = renameClubTaxonomyItem({
        kind: activeTaxonomySection,
        oldName,
        newName: cleanNext,
        clubTaxonomy: ctx.clubTaxonomy,
        drillLibrary: ctx.drillLibrary,
        videoLibrary: ctx.videoLibrary,
        recentDrillTags: ctx.recentDrillTags
      });
      if (!res.ok) {
        ctx.showToast(res.error || 'Could not update.');
        return;
      }
      editingItemKey = '';
      commitAllAndRefresh();
      const updatedTotal = res.drillsUpdated + res.videosUpdated;
      ctx.showToast(
        (res.merged ? 'Merged "' + oldName + '" into "' + res.newValue + '"' : 'Renamed "' + oldName + '" to "' + res.newValue + '"') +
          (updatedTotal > 0 ? ' across ' + updatedTotal + ' item(s).' : '.')
      );
    };

    listEl.querySelectorAll('.dev-tax-save-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const oldName = btn.getAttribute('data-tax-old') || '';
        const row = btn.closest('.dev-tax-row');
        const inp = row ? (row.querySelector('.dev-tax-inline-input') as HTMLInputElement | null) : null;
        saveInlineRename(oldName, inp ? inp.value : '');
      };
    });

    listEl.querySelectorAll('.dev-tax-inline-input').forEach(node => {
      const inp = node as HTMLInputElement;
      inp.onkeydown = e => {
        const oldName = inp.getAttribute('data-tax-old') || '';
        if (e.key === 'Enter') {
          e.preventDefault();
          saveInlineRename(oldName, inp.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          editingItemKey = '';
          renderListOnly();
        }
      };
    });

    listEl.querySelectorAll('.dev-tax-delete-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const targetName = btn.getAttribute('data-tax-name') || '';
        const count = parseInt(btn.getAttribute('data-tax-count') || '0', 10);
        const executeDelete = () => {
          const res = removeClubTaxonomyItem({
            kind: activeTaxonomySection,
            targetName,
            clubTaxonomy: ctx.clubTaxonomy,
            drillLibrary: ctx.drillLibrary,
            videoLibrary: ctx.videoLibrary,
            recentDrillTags: ctx.recentDrillTags
          });
          editingItemKey = '';
          commitAllAndRefresh();
          const clearedTotal = res.drillsUpdated + res.videosUpdated;
          ctx.showToast(
            'Removed ' +
              meta.singular.toLowerCase() +
              ' "' +
              targetName +
              '"' +
              (clearedTotal > 0 ? ' from ' + clearedTotal + ' item(s).' : '.')
          );
        };

        if (count > 0 && typeof ctx.openCustomConfirmModal === 'function') {
          ctx.openCustomConfirmModal({
            title: 'Delete ' + meta.singular + ' "' + targetName + '"?',
            message:
              activeTaxonomySection === 'tags'
                ? 'This will remove #' + targetName + ' from all ' + count + ' drill/video item(s) and the club tag list.'
                : 'This will clear this ' + meta.singular.toLowerCase() + ' from ' + count + ' drill/video item(s) and remove it from club lists.',
            confirmLabel: 'Delete ' + meta.singular,
            confirmBtnClass: 'btn btn-danger btn-sm',
            cancelLabel: 'Cancel',
            onConfirm: executeDelete
          });
        } else {
          executeDelete();
        }
      };
    });
  };

  renderListOnly();
}
