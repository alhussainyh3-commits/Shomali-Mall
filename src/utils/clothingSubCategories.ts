import type {
  CategoryId,
  ClothingSubCategory,
  ClothingSubCategoryFilter,
  Product,
} from '../types/marketplace';

export const CLOTHING_CATEGORY_ID: Exclude<CategoryId, 'all'> = 'clothing';

export const CLOTHING_SUB_CATEGORY_REQUIRED_ERROR =
  'يرجى اختيار القسم الفرعي للملابس (رجالي، نسائي، أو أطفال) قبل حفظ المنتج.';

export interface ClothingSubCategoryOption {
  id: ClothingSubCategory;
  label: string;
}

export interface ClothingSubCategoryTab {
  id: ClothingSubCategoryFilter;
  label: string;
}

export const CLOTHING_SUB_CATEGORIES: ReadonlyArray<ClothingSubCategoryOption> = [
  { id: 'men', label: 'رجالي' },
  { id: 'women', label: 'نسائي' },
  { id: 'kids', label: 'أطفال' },
];

export const CLOTHING_SUB_CATEGORY_TABS: ReadonlyArray<ClothingSubCategoryTab> = [
  { id: 'all', label: 'الكل' },
  ...CLOTHING_SUB_CATEGORIES,
];

const ARABIC_TO_SUB_CATEGORY: Record<string, ClothingSubCategory> = {
  رجالي: 'men',
  نسائي: 'women',
  أطفال: 'kids',
  اطفال: 'kids',
};

const VALID_SUB_CATEGORY_IDS = new Set<ClothingSubCategory>(['men', 'women', 'kids']);

/**
 * Parses and normalizes a raw sub-category value from UI state, local storage,
 * or Supabase into a strict ClothingSubCategory ('men' | 'women' | 'kids').
 */
export function parseClothingSubCategory(raw: unknown): ClothingSubCategory | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase() as ClothingSubCategory;
  if (VALID_SUB_CATEGORY_IDS.has(lower)) {
    return lower;
  }

  return ARABIC_TO_SUB_CATEGORY[trimmed];
}

/**
 * Returns the Arabic display label for a clothing sub-category, or null if invalid/unset.
 */
export function getClothingSubCategoryLabel(
  subCategory?: ClothingSubCategory | '' | null
): string | null {
  const parsed = parseClothingSubCategory(subCategory);
  if (!parsed) return null;
  return CLOTHING_SUB_CATEGORIES.find((item) => item.id === parsed)?.label ?? null;
}

/**
 * Formats a product's category label with its clothing sub-category when present
 * (e.g. "ملابس · رجالي").
 */
export function formatProductCategoryWithSubLabel(
  categoryLabel: string,
  category: Exclude<CategoryId, 'all'>,
  subCategory?: ClothingSubCategory
): string {
  if (category !== CLOTHING_CATEGORY_ID) return categoryLabel;
  const subLabel = getClothingSubCategoryLabel(subCategory);
  return subLabel ? `${categoryLabel} · ${subLabel}` : categoryLabel;
}

/**
 * Enforces mandatory sub-category selection whenever a merchant creates or edits
 * a product under the "الملابس" ('clothing') main category.
 */
export function validateProductClothingSubCategory(
  category: Exclude<CategoryId, 'all'>,
  subCategory?: ClothingSubCategory | string | null
): { ok: boolean; normalizedSubCategory?: ClothingSubCategory; error?: string } {
  if (category !== CLOTHING_CATEGORY_ID) {
    return { ok: true, normalizedSubCategory: undefined };
  }
  const parsed = parseClothingSubCategory(subCategory);
  if (!parsed) {
    return {
      ok: false,
      error: CLOTHING_SUB_CATEGORY_REQUIRED_ERROR,
    };
  }
  return { ok: true, normalizedSubCategory: parsed };
}

/**
 * Checks whether a product matches the active clothing sub-category filter.
 * - When activeCategory !== 'clothing', always passes (sub-filter is inactive).
 * - When activeSubCategory is 'all' (or omitted), all clothing products pass
 *   (including legacy untagged clothing items for full backward compatibility).
 * - When activeSubCategory is 'men' | 'women' | 'kids', only clothing products
 *   tagged with that exact subCategory pass.
 */
export function matchesClothingSubCategory(
  product: Pick<Product, 'category' | 'subCategory'>,
  activeCategory: CategoryId,
  activeSubCategory: ClothingSubCategoryFilter = 'all'
): boolean {
  if (activeCategory !== CLOTHING_CATEGORY_ID) {
    return true;
  }
  if (activeSubCategory === 'all') {
    return product.category === CLOTHING_CATEGORY_ID;
  }
  return (
    product.category === CLOTHING_CATEGORY_ID &&
    parseClothingSubCategory(product.subCategory) === activeSubCategory
  );
}
