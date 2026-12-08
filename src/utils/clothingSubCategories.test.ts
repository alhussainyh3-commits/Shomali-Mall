import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOTHING_SUB_CATEGORIES,
  CLOTHING_SUB_CATEGORY_REQUIRED_ERROR,
  CLOTHING_SUB_CATEGORY_TABS,
  formatProductCategoryWithSubLabel,
  getClothingSubCategoryLabel,
  matchesClothingSubCategory,
  parseClothingSubCategory,
  validateProductClothingSubCategory,
} from './clothingSubCategories';

test('CLOTHING_SUB_CATEGORIES and tabs expose required Arabic RTL options in order', () => {
  assert.deepEqual(
    CLOTHING_SUB_CATEGORIES.map((o) => [o.id, o.label]),
    [
      ['men', 'رجالي'],
      ['women', 'نسائي'],
      ['kids', 'أطفال'],
    ]
  );
  assert.deepEqual(
    CLOTHING_SUB_CATEGORY_TABS.map((t) => [t.id, t.label]),
    [
      ['all', 'الكل'],
      ['men', 'رجالي'],
      ['women', 'نسائي'],
      ['kids', 'أطفال'],
    ]
  );
});

test('parseClothingSubCategory normalizes English IDs and Arabic labels safely', () => {
  assert.equal(parseClothingSubCategory('men'), 'men');
  assert.equal(parseClothingSubCategory(' WOMEN '), 'women');
  assert.equal(parseClothingSubCategory('kids'), 'kids');
  assert.equal(parseClothingSubCategory('رجالي'), 'men');
  assert.equal(parseClothingSubCategory('نسائي'), 'women');
  assert.equal(parseClothingSubCategory('أطفال'), 'kids');
  assert.equal(parseClothingSubCategory('اطفال'), 'kids');
  assert.equal(parseClothingSubCategory(''), undefined);
  assert.equal(parseClothingSubCategory(null), undefined);
  assert.equal(parseClothingSubCategory('unknown'), undefined);
});

test('validateProductClothingSubCategory enforces mandatory selection only for clothing', () => {
  // Missing subCategory for clothing -> blocked with clear Arabic message
  const missing = validateProductClothingSubCategory('clothing', '');
  assert.equal(missing.ok, false);
  assert.equal(missing.error, CLOTHING_SUB_CATEGORY_REQUIRED_ERROR);

  const undef = validateProductClothingSubCategory('clothing', undefined);
  assert.equal(undef.ok, false);

  // Valid subCategory for clothing -> passes and returns normalized ID
  const validMen = validateProductClothingSubCategory('clothing', 'men');
  assert.equal(validMen.ok, true);
  assert.equal(validMen.normalizedSubCategory, 'men');

  const validKids = validateProductClothingSubCategory('clothing', 'أطفال');
  assert.equal(validKids.ok, true);
  assert.equal(validKids.normalizedSubCategory, 'kids');

  // Non-clothing categories always pass and strip any stray subCategory
  const nonClothing = validateProductClothingSubCategory('restaurants', 'men');
  assert.equal(nonClothing.ok, true);
  assert.equal(nonClothing.normalizedSubCategory, undefined);
});

test('matchesClothingSubCategory preserves backward compatibility for untagged items under all', () => {
  const menShirt = { category: 'clothing' as const, subCategory: 'men' as const };
  const womenDress = { category: 'clothing' as const, subCategory: 'women' as const };
  const kidsJacket = { category: 'clothing' as const, subCategory: 'kids' as const };
  const legacyUntagged = { category: 'clothing' as const, subCategory: undefined };
  const burger = { category: 'restaurants' as const, subCategory: undefined };

  // Under "clothing" + "all", all clothing products including untagged legacy ones match
  assert.equal(matchesClothingSubCategory(menShirt, 'clothing', 'all'), true);
  assert.equal(matchesClothingSubCategory(womenDress, 'clothing', 'all'), true);
  assert.equal(matchesClothingSubCategory(kidsJacket, 'clothing', 'all'), true);
  assert.equal(matchesClothingSubCategory(legacyUntagged, 'clothing', 'all'), true);
  assert.equal(matchesClothingSubCategory(burger, 'clothing', 'all'), false);

  // Under specific sub-categories, only exact tagged matches appear
  assert.equal(matchesClothingSubCategory(menShirt, 'clothing', 'men'), true);
  assert.equal(matchesClothingSubCategory(womenDress, 'clothing', 'men'), false);
  assert.equal(matchesClothingSubCategory(legacyUntagged, 'clothing', 'men'), false);

  assert.equal(matchesClothingSubCategory(womenDress, 'clothing', 'women'), true);
  assert.equal(matchesClothingSubCategory(kidsJacket, 'clothing', 'kids'), true);

  // Under any non-clothing main category, sub-category filter is ignored
  assert.equal(matchesClothingSubCategory(burger, 'restaurants', 'men'), true);
  assert.equal(matchesClothingSubCategory(legacyUntagged, 'all', 'women'), true);
});

test('getClothingSubCategoryLabel and formatProductCategoryWithSubLabel format labels cleanly', () => {
  assert.equal(getClothingSubCategoryLabel('men'), 'رجالي');
  assert.equal(getClothingSubCategoryLabel('women'), 'نسائي');
  assert.equal(getClothingSubCategoryLabel('kids'), 'أطفال');
  assert.equal(getClothingSubCategoryLabel(undefined), null);

  assert.equal(formatProductCategoryWithSubLabel('ملابس', 'clothing', 'men'), 'ملابس · رجالي');
  assert.equal(formatProductCategoryWithSubLabel('ملابس', 'clothing', undefined), 'ملابس');
  assert.equal(formatProductCategoryWithSubLabel('مطاعم', 'restaurants', 'men'), 'مطاعم');
});
