import {
  buildTaxonomyTypeRules,
  getTaxonomyCategory,
  getTaxonomyOptions,
  getTaxonomyTypeNames,
} from './clothingTaxonomy';

export const STANDARD_PATTERN_OPTIONS = getTaxonomyOptions('tops', 'Other', 'pattern');
export const TOP_TYPES = getTaxonomyTypeNames('tops');
export const TOP_TYPE_DESCRIPTIONS: Record<string, string> = Object.fromEntries(
  getTaxonomyCategory('tops').types.map(({ name, description }) => [name, description ?? '']),
);
export const TOP_CLASSIFICATION_RULES = {
  precedenceOverSleeveTypes: ['Bodysuit', 'Button-Up Shirt'],
  shortSleeveLengths: ['short', 'elbow'],
  longSleeveLengths: ['3/4', 'long'],
};
export function getTopPatternOptions(): string[] {
  return STANDARD_PATTERN_OPTIONS;
}
export interface TopTypeRules {
  sleeves: string[];
  lengths: string[];
  fits: string[];
  patterns: string[];
}
export const TOP_RULES: Record<string, TopTypeRules> = buildTaxonomyTypeRules('tops', {
  sleeves: 'sleeve_length',
  lengths: 'item_length',
  fits: 'fit',
  patterns: 'pattern',
});

const EMPTY_RULES: TopTypeRules = {
  sleeves: [],
  lengths: [],
  fits: [],
  patterns: [],
};
export function getTopTypeRules(type: string): TopTypeRules {
  return TOP_RULES[type.trim().toLowerCase()] ?? EMPTY_RULES;
}

export interface TopAttributes {
  category: string;
  sub_category?: string;
  pattern?: string;
  fit?: string;
  sleeve_length?: string;
  item_length?: string;
}
const valid = (options: string[], value?: string) =>
  options.find((option) => option === value?.trim().toLowerCase());

/** Normalize approved aliases without mutating the supplied item. */
export function normalizeTopsItem<T extends TopAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'tops') return item;
  const next = { ...item };
  const oldType = item.sub_category?.trim().toLowerCase();
  const sleeve = item.sleeve_length?.trim().toLowerCase();
  next.sub_category = valid(
    TOP_TYPES.map((type) => type.toLowerCase()),
    oldType,
  )
    ? TOP_TYPES.find((type) => type.toLowerCase() === oldType)
    : undefined;
  if (oldType === 'halter' || oldType === 'halter top') next.sub_category = 'Tank Top';
  if (oldType === 't-shirt' && ['long', 'long sleeve', '3/4', '3/4 sleeve'].includes(sleeve ?? ''))
    next.sub_category = 'Long Sleeve Top';
  if (!next.sub_category && oldType) next.sub_category = 'Other';
  const rules = getTopTypeRules(next.sub_category ?? '');
  next.sleeve_length = valid(
    rules.sleeves,
    (
      {
        long: 'long sleeve',
        short: 'short sleeve',
        half: 'short sleeve',
        'half sleeve': 'short sleeve',
        '3/4': 'long sleeve',
        '3/4 sleeve': 'long sleeve',
      } as Record<string, string>
    )[sleeve ?? ''] ?? sleeve,
  );
  next.item_length = valid(rules.lengths, item.item_length);
  next.fit = valid(rules.fits, item.fit?.toLowerCase() === 'fitted' ? 'slim' : item.fit);
  const pattern = item.pattern?.trim().toLowerCase();
  const aliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    geometric: 'graphic / printed',
    graphic: 'graphic / printed',
    printed: 'graphic / printed',
  };
  next.pattern = valid(getTopPatternOptions(), aliases[pattern ?? ''] ?? pattern);
  return next;
}
