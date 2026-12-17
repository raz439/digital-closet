import clothingTaxonomy from '../../../taxonomy/clothing.json';

/** Detail fields defined by the shared taxonomy (keys of ClothingItem.details). */
export type TaxonomyAttribute =
  | 'pattern'
  | 'fit'
  | 'item_length'
  | 'sleeve_length'
  | 'rise'
  | 'heel_height'
  | 'boot_length'
  | 'bag_size';

export interface TaxonomyType {
  name: string;
  description?: string;
  /** An attribute missing here does not apply to the type. */
  attributes: Partial<Record<TaxonomyAttribute, string[]>>;
}

export interface TaxonomyCategory {
  id: string;
  label: string;
  types: TaxonomyType[];
}

export interface ClothingTaxonomy {
  version: number;
  colors: string[];
  styles: string[];
  seasons: string[];
  attributes: Record<TaxonomyAttribute, string>;
  categories: TaxonomyCategory[];
}

/** The shared source of allowed values, also read by the backend. */
export const CLOTHING_TAXONOMY: ClothingTaxonomy = clothingTaxonomy;

export function getTaxonomyCategory(categoryId: string): TaxonomyCategory {
  const category = CLOTHING_TAXONOMY.categories.find(({ id }) => id === categoryId);
  if (!category) throw new Error(`Unknown taxonomy category: ${categoryId}`);
  return category;
}

export function getTaxonomyTypeNames(categoryId: string): string[] {
  return getTaxonomyCategory(categoryId).types.map(({ name }) => name);
}

/** Allowed values of one attribute for one type; empty when it does not apply. */
export function getTaxonomyOptions(
  categoryId: string,
  typeName: string,
  attribute: TaxonomyAttribute,
): string[] {
  const type = getTaxonomyCategory(categoryId).types.find(({ name }) => name === typeName);
  if (!type) throw new Error(`Unknown taxonomy type: ${categoryId} / ${typeName}`);
  return type.attributes[attribute] ?? [];
}

/** Per-type rules keyed by lowercase type name, with attributes renamed for existing callers. */
export function buildTaxonomyTypeRules<Field extends string>(
  categoryId: string,
  fields: Record<Field, TaxonomyAttribute>,
): Record<string, Record<Field, string[]>> {
  return Object.fromEntries(
    getTaxonomyCategory(categoryId).types.map((type) => [
      type.name.toLowerCase(),
      Object.fromEntries(
        Object.entries<TaxonomyAttribute>(fields).map(([field, attribute]) => [
          field,
          type.attributes[attribute] ?? [],
        ]),
      ) as Record<Field, string[]>,
    ]),
  );
}
