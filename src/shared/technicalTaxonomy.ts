export interface QuickTagGroup {
  group: string;
  tags: string[];
  isTechnicalSubcategory?: boolean;
}

export const TECHNICAL_SUBCATEGORY_TAXONOMY: Array<{
  subCategory: string;
  tags: string[];
}> = [
  {
    subCategory: 'Passing Types',
    tags: ['One-Two', 'Return Pass', 'Split', 'Long Ball', 'Set']
  },
  {
    subCategory: 'Final Third Passes',
    tags: ['Through Pass', 'Cross', 'Cut Back']
  },
  {
    subCategory: 'Finishing',
    tags: ['Side foot finish', '1v1 w/Keeper', 'Curling', 'Half Volley & Volley', 'Header', 'Chip']
  },
  {
    subCategory: 'Shooting',
    tags: ['Laces', 'Instep', 'Volley']
  },
  {
    subCategory: 'Dribbling',
    tags: ['Protect ball', 'Post Up moves', '1v1 Attacking moves', '1v1 Creating Space', 'Running w/ball']
  },
  {
    subCategory: 'Control & First Touch',
    tags: ['Opening', 'Turning', 'Aerial']
  }
];

export const TECHNICAL_SUBCATEGORIES: string[] = TECHNICAL_SUBCATEGORY_TAXONOMY.map(t => t.subCategory);

export const TECHNICAL_EXAMPLE_DRILL_KEYWORDS: string[] = [
  'Circuit',
  'Short Short Long',
  '4v1',
  'Diamond',
  'SS Balls',
  'To Boxes',
  'To mini goals',
  '3+2',
  'Set Shot',
  'Size 1 Balls',
  'Fast Finishing',
  'TTK',
  'Dutch Squares',
  'Mini goals turns',
  'On mannequin'
];

export const DRILL_QUICK_TAG_GROUPS_LIST: QuickTagGroup[] = [
  ...TECHNICAL_SUBCATEGORY_TAXONOMY.map(item => ({
    group: item.subCategory,
    tags: [...item.tags],
    isTechnicalSubcategory: true
  })),
  {
    group: 'Tactical',
    tags: [
      'Possession',
      'Rondo',
      'Pressing',
      'Defending',
      'Transition',
      'Counter-Attack',
      'Wide Play',
      'Build Out'
    ]
  },
  {
    group: 'Fitness & GK',
    tags: [
      'Speed & Agility',
      'SAQ',
      'Conditioning',
      'Footwork',
      'Goalkeeping',
      'Shot Stopping',
      'Distribution',
      'Warm-Up'
    ]
  }
];

export function findTechnicalSubcategorySpec(subCategoryVal: string) {
  const clean = String(subCategoryVal || '').trim().toLowerCase();
  if (!clean) return null;
  return (
    TECHNICAL_SUBCATEGORY_TAXONOMY.find(entry => entry.subCategory.toLowerCase() === clean) ||
    TECHNICAL_SUBCATEGORY_TAXONOMY.find(
      entry => entry.subCategory.toLowerCase().includes(clean) || clean.includes(entry.subCategory.toLowerCase())
    ) ||
    null
  );
}

export function getSortedQuickTagGroups(
  subCategoryVal: string,
  extraCustomTags: string[] = []
): Array<QuickTagGroup & { isMatchedSubCategory?: boolean }> {
  const matched = findTechnicalSubcategorySpec(subCategoryVal);
  const baseGroups = DRILL_QUICK_TAG_GROUPS_LIST.map(g => ({
    ...g,
    isMatchedSubCategory: Boolean(matched && g.group.toLowerCase() === matched.subCategory.toLowerCase())
  }));

  if (matched) {
    baseGroups.sort((a, b) => Number(b.isMatchedSubCategory) - Number(a.isMatchedSubCategory));
  }
  if (extraCustomTags.length > 0) {
    baseGroups.push({
      group: 'Custom',
      tags: extraCustomTags,
      isMatchedSubCategory: false
    });
  }
  return baseGroups;
}
