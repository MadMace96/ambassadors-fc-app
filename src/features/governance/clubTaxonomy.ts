import { DRILL_QUICK_TAG_GROUPS } from '../../shared/constants.ts';
import type { ClubTaxonomyConfig, TaxonomySectionKey } from '../../shared/contracts.ts';
import { TECHNICAL_SUBCATEGORIES } from '../../shared/technicalTaxonomy.ts';

export const DEFAULT_TAXONOMY_CATEGORIES: string[] = [
  'Technical',
  'Warm-Up',
  'Tactical',
  'Finishing',
  '1v1',
  'Possession',
  'Fitness',
  'Goalkeeping'
];

export const DEFAULT_TAXONOMY_SUBCATEGORIES: string[] = [
  ...TECHNICAL_SUBCATEGORIES,
  'Possession',
  'Rondo',
  'Pressing',
  'Transition',
  'Warm-Up',
  'Conditioning',
  'Goalkeeping'
];

export const DEFAULT_TAXONOMY_TAGS: string[] = Array.from(
  new Set(DRILL_QUICK_TAG_GROUPS.flatMap(g => g.tags))
);

export interface TaxonomyAuditEntry {
  name: string;
  drillCount: number;
  videoCount: number;
  totalCount: number;
  isConfigured: boolean;
}

export function normalizeTaxonomyLabel(raw: unknown, kind: TaxonomySectionKey): string {
  let clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (kind === 'tags') clean = clean.replace(/^#+/, '').trim();
  return clean;
}

export function dedupeCaseInsensitive(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  values.forEach(val => {
    const clean = String(val || '').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  });
  return out;
}

export function createDefaultClubTaxonomy(
  drillLibrary: Array<Record<string, any>> = [],
  videoLibrary: Array<Record<string, any>> = []
): ClubTaxonomyConfig {
  const cats = [...DEFAULT_TAXONOMY_CATEGORIES];
  const subs = [...DEFAULT_TAXONOMY_SUBCATEGORIES];
  const tags = [...DEFAULT_TAXONOMY_TAGS];

  const ingest = (list: Array<Record<string, any>>) => {
    (Array.isArray(list) ? list : []).forEach(item => {
      if (!item || item.deleted) return;
      const c = normalizeTaxonomyLabel(item.category, 'categories');
      const sc = normalizeTaxonomyLabel(item.subCategory, 'subCategories');
      if (c) cats.push(c);
      if (sc) subs.push(sc);
      if (Array.isArray(item.tags)) {
        item.tags.forEach((t: unknown) => {
          const cleanT = normalizeTaxonomyLabel(t, 'tags');
          if (cleanT) tags.push(cleanT);
        });
      }
    });
  };

  ingest(drillLibrary);
  ingest(videoLibrary);

  return {
    categories: dedupeCaseInsensitive(cats),
    subCategories: dedupeCaseInsensitive(subs),
    tags: dedupeCaseInsensitive(tags),
    updatedAt: 0
  };
}

export function normalizeClubTaxonomyConfig(
  raw: Record<string, any> | null | undefined,
  drillLibrary: Array<Record<string, any>> = [],
  videoLibrary: Array<Record<string, any>> = []
): ClubTaxonomyConfig {
  const fallback = createDefaultClubTaxonomy(drillLibrary, videoLibrary);
  if (!raw || typeof raw !== 'object') return fallback;
  return {
    categories: Array.isArray(raw.categories)
      ? dedupeCaseInsensitive(raw.categories.map(v => normalizeTaxonomyLabel(v, 'categories')))
      : fallback.categories,
    subCategories: Array.isArray(raw.subCategories)
      ? dedupeCaseInsensitive(raw.subCategories.map(v => normalizeTaxonomyLabel(v, 'subCategories')))
      : fallback.subCategories,
    tags: Array.isArray(raw.tags)
      ? dedupeCaseInsensitive(raw.tags.map(v => normalizeTaxonomyLabel(v, 'tags')))
      : fallback.tags,
    updatedAt: Number(raw.updatedAt || 0)
  };
}

export function buildTaxonomyAuditList(
  kind: TaxonomySectionKey,
  clubTaxonomy: ClubTaxonomyConfig,
  drillLibrary: Array<Record<string, any>> = [],
  videoLibrary: Array<Record<string, any>> = []
): TaxonomyAuditEntry[] {
  const map = new Map<string, TaxonomyAuditEntry>();

  const ensureEntry = (label: string, isConfigured: boolean): TaxonomyAuditEntry | null => {
    const clean = normalizeTaxonomyLabel(label, kind);
    if (!clean) return null;
    const key = clean.toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        name: clean,
        drillCount: 0,
        videoCount: 0,
        totalCount: 0,
        isConfigured
      };
      map.set(key, entry);
    } else if (isConfigured) {
      entry.isConfigured = true;
    }
    return entry;
  };

  const configuredList = Array.isArray(clubTaxonomy?.[kind]) ? clubTaxonomy[kind] : [];
  configuredList.forEach(item => {
    ensureEntry(item, true);
  });

  const tallyItem = (item: Record<string, any>, source: 'drill' | 'video') => {
    if (!item || item.deleted) return;
    if (kind === 'categories') {
      const entry = ensureEntry(item.category, false);
      if (entry) {
        if (source === 'drill') entry.drillCount += 1;
        else entry.videoCount += 1;
        entry.totalCount += 1;
      }
    } else if (kind === 'subCategories') {
      const entry = ensureEntry(item.subCategory, false);
      if (entry) {
        if (source === 'drill') entry.drillCount += 1;
        else entry.videoCount += 1;
        entry.totalCount += 1;
      }
    } else if (Array.isArray(item.tags)) {
      const seenItemTags = new Set<string>();
      item.tags.forEach((rawTag: unknown) => {
        const cleanTag = normalizeTaxonomyLabel(rawTag, 'tags');
        if (!cleanTag) return;
        const lower = cleanTag.toLowerCase();
        if (seenItemTags.has(lower)) return;
        seenItemTags.add(lower);
        const entry = ensureEntry(cleanTag, false);
        if (entry) {
          if (source === 'drill') entry.drillCount += 1;
          else entry.videoCount += 1;
          entry.totalCount += 1;
        }
      });
    }
  };

  (Array.isArray(drillLibrary) ? drillLibrary : []).forEach(d => tallyItem(d, 'drill'));
  (Array.isArray(videoLibrary) ? videoLibrary : []).forEach(v => tallyItem(v, 'video'));

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export function addClubTaxonomyItem(
  kind: TaxonomySectionKey,
  rawName: string,
  clubTaxonomy: ClubTaxonomyConfig
): { ok: boolean; added: boolean; value: string; error?: string } {
  const clean = normalizeTaxonomyLabel(rawName, kind);
  if (!clean) {
    return { ok: false, added: false, value: '', error: 'Enter a non-empty name.' };
  }
  const list = Array.isArray(clubTaxonomy[kind]) ? clubTaxonomy[kind] : [];
  const existsIdx = list.findIndex(item => item.toLowerCase() === clean.toLowerCase());
  if (existsIdx >= 0) {
    return { ok: true, added: false, value: list[existsIdx] };
  }
  list.push(clean);
  clubTaxonomy[kind] = dedupeCaseInsensitive(list);
  clubTaxonomy.updatedAt = Date.now();
  return { ok: true, added: true, value: clean };
}

export function syncTaxonomyEntriesFromItem(
  clubTaxonomy: ClubTaxonomyConfig,
  entry: { category?: string; subCategory?: string; tags?: string[] }
): boolean {
  let changed = false;
  if (entry.category) {
    const res = addClubTaxonomyItem('categories', entry.category, clubTaxonomy);
    if (res.added) changed = true;
  }
  if (entry.subCategory) {
    const res = addClubTaxonomyItem('subCategories', entry.subCategory, clubTaxonomy);
    if (res.added) changed = true;
  }
  if (Array.isArray(entry.tags)) {
    entry.tags.forEach(tag => {
      const res = addClubTaxonomyItem('tags', tag, clubTaxonomy);
      if (res.added) changed = true;
    });
  }
  return changed;
}

export function populateTaxonomyDatalists(
  clubTaxonomy: ClubTaxonomyConfig | null | undefined,
  drillLibrary: Array<Record<string, any>> = [],
  videoLibrary: Array<Record<string, any>> = []
): void {
  if (typeof document === 'undefined') return;
  const fallbackTax = clubTaxonomy || createDefaultClubTaxonomy(drillLibrary, videoLibrary);
  const cats = buildTaxonomyAuditList('categories', fallbackTax, drillLibrary, videoLibrary).map(e => e.name);
  const subs = dedupeCaseInsensitive([
    ...TECHNICAL_SUBCATEGORIES,
    ...buildTaxonomyAuditList('subCategories', fallbackTax, drillLibrary, videoLibrary).map(e => e.name)
  ]);

  const catListEl = document.getElementById('modalDrillCategoryDatalist');
  if (catListEl) {
    catListEl.innerHTML = cats
      .map(c => '<option value="' + c.replace(/"/g, '&quot;') + '"></option>')
      .join('');
  }
  const subListEl = document.getElementById('modalDrillSubCategoryDatalist');
  if (subListEl) {
    subListEl.innerHTML = subs
      .map(sc => '<option value="' + sc.replace(/"/g, '&quot;') + '"></option>')
      .join('');
  }
}

export function renameClubTaxonomyItem(params: {
  kind: TaxonomySectionKey;
  oldName: string;
  newName: string;
  clubTaxonomy: ClubTaxonomyConfig;
  drillLibrary: Array<Record<string, any>>;
  videoLibrary: Array<Record<string, any>>;
  recentDrillTags?: string[];
}): {
  ok: boolean;
  merged: boolean;
  newValue: string;
  drillsUpdated: number;
  videosUpdated: number;
  error?: string;
} {
  const { kind, oldName, newName, clubTaxonomy, drillLibrary, videoLibrary, recentDrillTags } = params;
  const cleanOld = normalizeTaxonomyLabel(oldName, kind);
  const cleanNew = normalizeTaxonomyLabel(newName, kind);
  if (!cleanOld || !cleanNew) {
    return { ok: false, merged: false, newValue: '', drillsUpdated: 0, videosUpdated: 0, error: 'Name cannot be empty.' };
  }
  const oldLower = cleanOld.toLowerCase();
  const newLower = cleanNew.toLowerCase();

  const currentList = Array.isArray(clubTaxonomy[kind]) ? [...clubTaxonomy[kind]] : [];
  const merged = oldLower !== newLower && currentList.some(x => x.toLowerCase() === newLower);

  let replacedInList = false;
  const nextList: string[] = [];
  const seen = new Set<string>();
  currentList.forEach(item => {
    const isOld = item.toLowerCase() === oldLower;
    const candidate = isOld ? cleanNew : item;
    if (isOld) replacedInList = true;
    const key = candidate.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      nextList.push(candidate);
    }
  });
  if (!replacedInList && !seen.has(newLower)) {
    nextList.push(cleanNew);
  }
  clubTaxonomy[kind] = nextList;
  const nowTs = Date.now();
  clubTaxonomy.updatedAt = nowTs;

  const updateCollection = (list: Array<Record<string, any>>): number => {
    let count = 0;
    (Array.isArray(list) ? list : []).forEach(item => {
      if (!item || item.deleted) return;
      if (kind === 'categories') {
        const cur = normalizeTaxonomyLabel(item.category, 'categories');
        if (cur.toLowerCase() === oldLower && cur !== cleanNew) {
          item.category = cleanNew;
          item.customEdited = true;
          item.updatedAt = nowTs;
          count += 1;
        }
      } else if (kind === 'subCategories') {
        const cur = normalizeTaxonomyLabel(item.subCategory, 'subCategories');
        if (cur.toLowerCase() === oldLower && cur !== cleanNew) {
          item.subCategory = cleanNew;
          item.customEdited = true;
          item.updatedAt = nowTs;
          count += 1;
        }
      } else if (Array.isArray(item.tags)) {
        let hit = false;
        const nextTags: string[] = [];
        const tagSeen = new Set<string>();
        item.tags.forEach((rawTag: unknown) => {
          const cleanT = normalizeTaxonomyLabel(rawTag, 'tags');
          if (!cleanT) return;
          const isMatch = cleanT.toLowerCase() === oldLower;
          const nextT = isMatch ? cleanNew : cleanT;
          if (isMatch && cleanT !== cleanNew) hit = true;
          const key = nextT.toLowerCase();
          if (!tagSeen.has(key)) {
            tagSeen.add(key);
            nextTags.push(nextT);
          } else if (isMatch) {
            hit = true;
          }
        });
        if (hit) {
          item.tags = nextTags;
          item.customEdited = true;
          item.updatedAt = nowTs;
          count += 1;
        }
      }
    });
    return count;
  };

  const drillsUpdated = updateCollection(drillLibrary);
  const videosUpdated = updateCollection(videoLibrary);

  if (kind === 'tags' && Array.isArray(recentDrillTags)) {
    const nextRecent: string[] = [];
    const seenRecent = new Set<string>();
    recentDrillTags.forEach(t => {
      const cleanT = normalizeTaxonomyLabel(t, 'tags');
      if (!cleanT) return;
      const val = cleanT.toLowerCase() === oldLower ? cleanNew : cleanT;
      if (!seenRecent.has(val.toLowerCase())) {
        seenRecent.add(val.toLowerCase());
        nextRecent.push(val);
      }
    });
    recentDrillTags.splice(0, recentDrillTags.length, ...nextRecent);
    try {
      localStorage.setItem('afc_recent_drill_tags', JSON.stringify(recentDrillTags));
    } catch {
      /* ignore */
    }
  }

  return { ok: true, merged, newValue: cleanNew, drillsUpdated, videosUpdated };
}

export function removeClubTaxonomyItem(params: {
  kind: TaxonomySectionKey;
  targetName: string;
  clubTaxonomy: ClubTaxonomyConfig;
  drillLibrary: Array<Record<string, any>>;
  videoLibrary: Array<Record<string, any>>;
  recentDrillTags?: string[];
}): {
  ok: boolean;
  drillsUpdated: number;
  videosUpdated: number;
} {
  const { kind, targetName, clubTaxonomy, drillLibrary, videoLibrary, recentDrillTags } = params;
  const cleanTarget = normalizeTaxonomyLabel(targetName, kind);
  if (!cleanTarget) return { ok: false, drillsUpdated: 0, videosUpdated: 0 };
  const targetLower = cleanTarget.toLowerCase();

  clubTaxonomy[kind] = (Array.isArray(clubTaxonomy[kind]) ? clubTaxonomy[kind] : []).filter(
    item => item.toLowerCase() !== targetLower
  );
  const nowTs = Date.now();
  clubTaxonomy.updatedAt = nowTs;

  const stripCollection = (list: Array<Record<string, any>>): number => {
    let count = 0;
    (Array.isArray(list) ? list : []).forEach(item => {
      if (!item || item.deleted) return;
      if (kind === 'categories') {
        const cur = normalizeTaxonomyLabel(item.category, 'categories');
        if (cur.toLowerCase() === targetLower) {
          item.category = '';
          item.customEdited = true;
          item.updatedAt = nowTs;
          count += 1;
        }
      } else if (kind === 'subCategories') {
        const cur = normalizeTaxonomyLabel(item.subCategory, 'subCategories');
        if (cur.toLowerCase() === targetLower) {
          item.subCategory = '';
          item.customEdited = true;
          item.updatedAt = nowTs;
          count += 1;
        }
      } else if (Array.isArray(item.tags)) {
        const filtered = item.tags.filter((rawTag: unknown) => {
          const cleanT = normalizeTaxonomyLabel(rawTag, 'tags');
          return cleanT.toLowerCase() !== targetLower;
        });
        if (filtered.length !== item.tags.length) {
          item.tags = filtered;
          item.customEdited = true;
          item.updatedAt = nowTs;
          count += 1;
        }
      }
    });
    return count;
  };

  const drillsUpdated = stripCollection(drillLibrary);
  const videosUpdated = stripCollection(videoLibrary);

  if (kind === 'tags' && Array.isArray(recentDrillTags)) {
    const filteredRecent = recentDrillTags.filter(t => t.toLowerCase() !== targetLower);
    recentDrillTags.splice(0, recentDrillTags.length, ...filteredRecent);
    try {
      localStorage.setItem('afc_recent_drill_tags', JSON.stringify(recentDrillTags));
    } catch {
      /* ignore */
    }
  }

  return { ok: true, drillsUpdated, videosUpdated };
}
