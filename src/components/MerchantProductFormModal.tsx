import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Images,
  Star,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import type { CategoryId, ClothingSubCategory } from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import {
  CLOTHING_CATEGORY_ID,
  CLOTHING_SUB_CATEGORIES,
} from '../utils/clothingSubCategories';
import { MAX_PRODUCT_IMAGES } from '../utils/marketplace';
import { modalScrollLock } from '../utils/modalScrollLock';
import { formatImageCounterArabic } from '../utils/productPostMedia';
import { ResilientImage } from './ResilientImage';

interface MerchantProductFormModalProps {
  isEditing: boolean;
  prodName: string;
  prodCategory: Exclude<CategoryId, 'all'>;
  prodSubCategory: ClothingSubCategory | '';
  prodPrice: string;
  prodDescription: string;
  prodImages: string[];
  mediaLoading: boolean;
  isSubmitting?: boolean;
  prodError: string;
  onChangeName: (value: string) => void;
  onChangeCategory: (value: Exclude<CategoryId, 'all'>) => void;
  onChangeSubCategory: (value: ClothingSubCategory) => void;
  onChangePrice: (value: string) => void;
  onChangeDescription: (value: string) => void;
  onUploadImages: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveImage: (index: number) => void;
  onSetCoverImage: (index: number) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/**
 * Full-screen solid opaque modal (100% bg-white in light mode, solid #11192C in dark mode)
 * rendered directly into document.body via React Portal so background dashboard content
 * never bleeds through underneath form fields.
 */
export function MerchantProductFormModal({
  isEditing,
  prodName,
  prodCategory,
  prodSubCategory,
  prodPrice,
  prodDescription,
  prodImages,
  mediaLoading,
  isSubmitting = false,
  prodError,
  onChangeName,
  onChangeCategory,
  onChangeSubCategory,
  onChangePrice,
  onChangeDescription,
  onUploadImages,
  onRemoveImage,
  onSetCoverImage,
  onSubmit,
  onClose,
}: MerchantProductFormModalProps) {

  useEffect(() => {
    modalScrollLock.lock();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      modalScrollLock.unlock();
    };
  }, [onClose]);

  const modalNode = (
    <div
      data-testid="publish-product-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-product-title"
      className="fixed inset-0 z-[95] w-full h-[100dvh] bg-white dark:bg-[#11192C] flex flex-col overflow-hidden"
    >
      {/* Solid Sticky Top Bar */}
      <header className="shrink-0 bg-white dark:bg-[#11192C] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="new-product-title"
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug truncate"
            >
              {isEditing ? 'تعديل بيانات المنتج' : 'نشر منتج جديد'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {isEditing
                ? 'حدّث التفاصيل والصور واختر الصورة الرئيسية للعرض'
                : 'أضف تفاصيل منتجك وصوره ليظهر مباشرة لزبائن متجرك'}
            </p>
          </div>
          <button
            type="button"
            data-testid="close-product-modal-btn"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Solid Scrollable Form Body */}
      <form
        onSubmit={onSubmit}
        className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#11192C]"
      >
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-white dark:bg-[#11192C]">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 space-y-5">
            {/* Product Name */}
            <div className="space-y-1.5">
              <label
                htmlFor="prod-name"
                className="block text-xs font-extrabold text-slate-800 dark:text-slate-200"
              >
                اسم المنتج
              </label>
              <input
                id="prod-name"
                type="text"
                value={prodName}
                onChange={(e) => onChangeName(e.target.value)}
                placeholder="مثال: كيلو رمان شوملي حلو"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm"
              />
            </div>

            {/* Main Category + Dynamic Mandatory Clothing Sub-Category */}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="prod-category"
                  className="block text-xs font-extrabold text-slate-800 dark:text-slate-200"
                >
                  القسم الرئيسي
                </label>
                <select
                  id="prod-category"
                  data-testid="prod-category-select"
                  value={prodCategory}
                  onChange={(e) =>
                    onChangeCategory(e.target.value as Exclude<CategoryId, 'all'>)
                  }
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm font-bold cursor-pointer"
                >
                  {CATEGORIES.filter((cat) => cat.id !== 'all').map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {prodCategory === CLOTHING_CATEGORY_ID && (
                <div
                  data-testid="clothing-subcategory-selector"
                  className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                    prodError && !prodSubCategory
                      ? 'border-red-300 dark:border-red-700 bg-red-50/50 dark:bg-red-950/25'
                      : 'border-blue-200/80 dark:border-blue-900/60 bg-blue-50/45 dark:bg-blue-950/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Tag
                        className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0"
                        aria-hidden="true"
                      />
                      <span>القسم الفرعي للملابس</span>
                      <span className="text-red-600 dark:text-red-400" aria-hidden="true">
                        *
                      </span>
                    </span>
                    <span className="text-[11px] font-bold text-[#1D63D8] dark:text-[#60A5FA]">
                      اختيار إجباري
                    </span>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="القسم الفرعي للملابس"
                    aria-required="true"
                    className="grid grid-cols-3 gap-2"
                  >
                    {CLOTHING_SUB_CATEGORIES.map((option) => {
                      const isSelected = prodSubCategory === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          data-testid={`clothing-subcategory-option-${option.id}`}
                          onClick={() => onChangeSubCategory(option.id)}
                          className={`h-11 px-3 rounded-xl text-xs sm:text-sm font-extrabold border transition-[box-shadow,border-color] duration-150 cursor-pointer flex items-center justify-center ${
                            isSelected
                              ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white border-transparent shadow-xs'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#1D63D8]/60 hover:text-[#1D63D8] dark:hover:text-[#60A5FA]'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>

                  {prodError && !prodSubCategory && (
                    <p
                      data-testid="clothing-subcategory-inline-error"
                      className="text-xs font-bold text-red-600 dark:text-red-400"
                    >
                      {prodError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Price & Short Description */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="prod-price"
                  className="block text-xs font-extrabold text-slate-800 dark:text-slate-200"
                >
                  السعر (د.ع)
                </label>
                <input
                  id="prod-price"
                  type="number"
                  min={250}
                  step={250}
                  value={prodPrice}
                  onChange={(e) => onChangePrice(e.target.value)}
                  placeholder="مثال: 3500"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm font-mono-num"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="prod-desc"
                  className="block text-xs font-extrabold text-slate-800 dark:text-slate-200"
                >
                  وصف قصير (اختياري)
                </label>
                <input
                  id="prod-desc"
                  type="text"
                  value={prodDescription}
                  onChange={(e) => onChangeDescription(e.target.value)}
                  placeholder="طازج وتوصيل سريع"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm"
                />
              </div>
            </div>

            {/* Upgraded Product Images Section */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  data-testid="merchant-product-images-count"
                  className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5"
                >
                  <Images className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                  <span>صور المنتج</span>
                </span>
                <span
                  data-testid="merchant-product-images-progress"
                  className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums"
                >
                  {formatImageCounterArabic(prodImages.length, MAX_PRODUCT_IMAGES)}
                </span>
              </div>

              {/* Cover Selection Guidance */}
              {prodImages.length > 0 && (
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  اضغط على أي صورة لتعيينها كـ{' '}
                  <strong className="text-slate-900 dark:text-white">صورة رئيسية (غلاف)</strong>{' '}
                  تظهر أولاً للزبائن في السوق.
                </p>
              )}

              {/* Clickable Image Thumbnails Grid */}
              {prodImages.length > 0 && (
                <div
                  data-testid="product-images-gallery"
                  className="grid grid-cols-3 sm:grid-cols-4 gap-2.5"
                >
                  {prodImages.map((imgUrl, idx) => {
                    const isCover = idx === 0;
                    return (
                      <div
                        key={`${imgUrl.slice(0, 32)}-${idx}`}
                        data-testid={`product-image-tile-${idx}`}
                        data-is-cover={isCover ? 'true' : 'false'}
                        className={`relative aspect-square rounded-xl overflow-hidden bg-white dark:bg-slate-800 transition-all ${
                          isCover
                            ? 'ring-2 ring-[#1D63D8] dark:ring-[#60A5FA] border border-[#1D63D8]/40'
                            : 'border border-slate-200 dark:border-slate-700 hover:border-[#1D63D8]/70'
                        }`}
                      >
                        <button
                          type="button"
                          data-testid={`set-cover-image-btn-${idx}`}
                          onClick={() => onSetCoverImage(idx)}
                          aria-label={
                            isCover
                              ? `الصورة ${idx + 1} هي الصورة الرئيسية الحالية`
                              : `تعيين الصورة رقم ${idx + 1} كصورة رئيسية (غلاف)`
                          }
                          aria-pressed={isCover}
                          className="w-full h-full block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D63D8]"
                        >
                          <ResilientImage
                            src={imgUrl}
                            alt={`صورة المنتج ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          {isCover ? (
                            <span
                              data-testid="product-cover-badge"
                              className="absolute inset-x-0 bottom-0 py-1 px-1.5 bg-[#083B9C]/90 text-white text-[10px] font-extrabold flex items-center justify-center gap-1"
                            >
                              <Star className="w-2.5 h-2.5 fill-[#F5D076] text-[#F5D076] shrink-0" aria-hidden="true" />
                              <span>رئيسية (غلاف)</span>
                            </span>
                          ) : (
                            <span className="absolute inset-x-0 bottom-0 py-1 px-1 bg-slate-950/65 text-white/95 text-[10px] font-bold text-center">
                              تعيين كغلاف
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveImage(idx);
                          }}
                          aria-label={`حذف صورة رقم ${idx + 1}`}
                          className="w-6 h-6 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center absolute top-1.5 left-1.5 cursor-pointer shadow-xs transition-colors"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Prominent Primary Upload Control */}
              <div className="pt-1">
                <label
                  htmlFor="prod-multi-images"
                  className="w-full min-h-[44px] h-11 px-4 rounded-xl bg-[#1D63D8] hover:bg-[#1552B8] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                >
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>رفع صور من جهازك</span>
                </label>
                <input
                  id="prod-multi-images"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={onUploadImages}
                  className="sr-only"
                />
              </div>
            </div>

            {mediaLoading && (
              <p className="text-xs font-bold text-[#1D63D8] dark:text-[#60A5FA]">
                جاري تجهيز الصور...
              </p>
            )}
          </div>
        </div>

        {/* Solid Sticky Bottom Action Bar + Always-Visible Validation Alert */}
        <div className="shrink-0 bg-white dark:bg-[#11192C] border-t border-slate-200 dark:border-slate-800">
          {prodError && (
            <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-3">
              <p
                role="alert"
                data-testid="prod-form-error"
                className="text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl px-3.5 py-2.5"
              >
                {prodError}
              </p>
            </div>
          )}
          <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] flex items-center gap-2.5">
            <button
              type="submit"
              data-testid="submit-product-modal-btn"
              disabled={mediaLoading || isSubmitting}
              className="flex-1 h-12 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed text-white font-extrabold text-sm cursor-pointer shadow-xs transition-all"
            >
              {isSubmitting
                ? 'جاري الحفظ في قاعدة البيانات...'
                : mediaLoading
                  ? 'جاري رفع الصور...'
                  : isEditing
                    ? 'حفظ التعديلات'
                    : 'نشر المنتج الآن'}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="h-12 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer shrink-0 transition-colors"
            >
              إلغاء
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  if (typeof document === 'undefined') {
    return modalNode;
  }

  return createPortal(modalNode, document.body);
}
