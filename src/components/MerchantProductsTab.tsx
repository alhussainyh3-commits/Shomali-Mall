import { useMemo, useState } from 'react';
import {
  Images,
  Package,
  Pencil,
  Pin,
  PinOff,
  PlusCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Product } from '../types/marketplace';
import { getClothingSubCategoryLabel } from '../utils/clothingSubCategories';
import { formatIQD } from '../utils/marketplace';
import {
  computeMerchantProductFilterCounts,
  filterMerchantProducts,
  type MerchantProductAvailabilityFilter,
} from '../utils/merchantDashboard';
import { getProductMediaImages } from '../utils/productPostMedia';
import { ResilientImage } from './ResilientImage';

interface MerchantProductsTabProps {
  products: Product[];
  onOpenNewProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onToggleProductAvailability: (product: Product, nextAvailable: boolean) => void;
  onToggleProductPin: (product: Product, nextPinned: boolean) => void;
  onPreviewProduct: (product: Product) => void;
}

export function MerchantProductsTab({
  products,
  onOpenNewProduct,
  onEditProduct,
  onDeleteProduct,
  onToggleProductAvailability,
  onToggleProductPin,
  onPreviewProduct,
}: MerchantProductsTabProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [availabilityFilter, setAvailabilityFilter] =
    useState<MerchantProductAvailabilityFilter>('all');

  const counts = useMemo(
    () => computeMerchantProductFilterCounts(products),
    [products]
  );

  const pinnedCount = useMemo(
    () => products.filter((p) => Boolean(p.isPinned)).length,
    [products]
  );

  const filteredProducts = useMemo(
    () => filterMerchantProducts(products, searchQuery, availabilityFilter),
    [products, searchQuery, availabilityFilter]
  );

  const filterButtons: Array<{
    id: MerchantProductAvailabilityFilter;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: 'الكل', count: counts.all },
    { id: 'available', label: 'متوفر', count: counts.available },
    { id: 'out_of_stock', label: 'نفذت الكمية', count: counts.outOfStock },
  ];

  const hasActiveFilter = searchQuery.trim().length > 0 || availabilityFilter !== 'all';

  return (
    <section
      data-testid="merchant-published-products-section"
      aria-labelledby="merchant-products-heading"
      className="space-y-4"
    >
      {/* Clean Header & Single Primary CTA ("+ انشر منتج جديد" only) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2
            id="merchant-products-heading"
            className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white"
          >
            إدارة المنتجات ({counts.all})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            متوفر: {counts.available}
            {counts.outOfStock > 0 ? ` · نفذت الكمية: ${counts.outOfStock}` : ''}
            {pinnedCount > 0 ? ` · مثبت: ${pinnedCount}` : ''}
          </p>
        </div>

        <button
          type="button"
          data-testid="merchant-publish-product-btn"
          onClick={onOpenNewProduct}
          className="w-full sm:w-auto h-11 px-5 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs cursor-pointer whitespace-nowrap transition-all"
        >
          <PlusCircle className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
          <span>انشر منتج جديد</span>
        </button>
      </div>

      {/* Fast Search Bar + Compact Availability Filters */}
      {products.length > 0 && (
        <div
          data-testid="merchant-products-toolbar"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5"
        >
          {/* Search Input */}
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="merchant-products-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم المنتج..."
              aria-label="ابحث باسم المنتج"
              className="w-full h-10 pr-10 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs sm:text-sm focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="مسح البحث"
                className="w-7 h-7 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center absolute left-1.5 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Compact Segmented Availability Filter */}
          <div
            role="group"
            aria-label="تصفية المنتجات حسب التوفر"
            data-testid="merchant-products-filter-bar"
            className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl"
          >
            {filterButtons.map((btn) => {
              const isActive = availabilityFilter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  data-testid={`merchant-products-filter-${btn.id}`}
                  aria-pressed={isActive}
                  onClick={() => setAvailabilityFilter(btn.id)}
                  className={`h-9 px-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-all ${
                    isActive
                      ? 'bg-white dark:bg-[#18243E] text-[#1D63D8] dark:text-[#60A5FA] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{btn.label}</span>
                  <span className="font-mono-num text-[11px] opacity-80">
                    ({btn.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-Width Facebook-Post-Style Product Feed */}
      {products.length === 0 ? (
        <div className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 py-12 px-4 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            لم تقم بنشر أي منتجات بعد. اضغط على «انشر منتج جديد» لإضافة أول منتج في متجرك.
          </p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div
          data-testid="merchant-products-no-results"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-3"
        >
          <Search className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
          <p className="text-sm font-extrabold text-slate-700 dark:text-slate-200">
            لا توجد منتجات مطابقة للبحث أو الفلتر المحدد
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setAvailabilityFilter('all');
              }}
              className="h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors"
            >
              عرض كل المنتجات
            </button>
          )}
        </div>
      ) : (
        <div
          data-testid="merchant-products-management-list"
          className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start"
        >
          {filteredProducts.map((product) => {
            const images = getProductMediaImages(product);
            const coverImage = images[0] ?? product.image;
            const isAvailable = product.isAvailable !== false;
            const isPinned = Boolean(product.isPinned);
            const isConfirmingDelete = confirmDeleteId === product.id;
            const clothingSubLabel =
              product.category === 'clothing'
                ? getClothingSubCategoryLabel(product.subCategory)
                : null;

            return (
              <article
                key={product.id}
                data-testid={`merchant-product-row-${product.id}`}
                data-pinned={isPinned ? 'true' : 'false'}
                className={`bg-white dark:bg-[#11192C] rounded-2xl border overflow-hidden shadow-xs transition-all ${
                  isPinned
                    ? 'border-amber-300 dark:border-amber-500/50 ring-1 ring-amber-200/70 dark:ring-amber-500/20'
                    : isAvailable
                      ? 'border-slate-200 dark:border-slate-800'
                      : 'border-slate-200/80 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-900/40'
                }`}
              >
                {/* 1. Post Header: Pinned Badge (if pinned) + Clothing Sub-category + Product Name + Price */}
                <div className="px-4 pt-3.5 pb-3 space-y-2">
                  {(isPinned || clothingSubLabel) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isPinned && (
                        <span
                          data-testid={`merchant-product-pinned-badge-${product.id}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/90 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70 text-[11px] font-extrabold"
                        >
                          <Pin className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                          <span>مثبت في الأعلى</span>
                        </span>
                      )}
                      {clothingSubLabel && (
                        <span
                          data-testid={`merchant-product-subcategory-${product.id}`}
                          className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-blue-50 text-[#1D63D8] border border-blue-200/80 dark:bg-blue-950/50 dark:text-[#60A5FA] dark:border-blue-800/70 text-[11px] font-extrabold"
                        >
                          ملابس · {clothingSubLabel}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-3">
                    <h3
                      className={`text-base font-extrabold leading-snug line-clamp-2 ${
                        isAvailable
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400 line-through decoration-slate-400/70'
                      }`}
                    >
                      {product.name}
                    </h3>

                    <span className="px-2.5 py-1 rounded-xl bg-blue-50/90 dark:bg-blue-950/50 text-[#1D63D8] dark:text-[#60A5FA] text-sm sm:text-base font-extrabold font-mono-num whitespace-nowrap shrink-0">
                      {formatIQD(product.price)}
                    </span>
                  </div>

                  {product.description && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                      {product.description}
                    </p>
                  )}
                </div>

                {/* 2. Post Media: Full-Width Product Cover Image + Multi-Image Count Badge */}
                <button
                  type="button"
                  onClick={() => onPreviewProduct(product)}
                  aria-label={`معاينة صور ${product.name}`}
                  className="relative block w-full aspect-[4/3] bg-slate-100 dark:bg-slate-800/80 border-y border-slate-100 dark:border-slate-800/80 overflow-hidden cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D63D8]"
                >
                  <ResilientImage
                    src={coverImage}
                    alt={product.name}
                    data-testid={`merchant-product-cover-${product.id}`}
                    className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02] ${
                      isAvailable ? '' : 'opacity-55 grayscale-[40%]'
                    }`}
                  />

                  {!isAvailable && (
                    <span className="pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-xl bg-slate-950/80 text-white text-xs font-extrabold backdrop-blur-xs">
                      نفذت الكمية
                    </span>
                  )}

                  {images.length > 1 && (
                    <span
                      data-testid={`merchant-product-image-count-${product.id}`}
                      className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 rounded-xl bg-slate-950/75 text-white text-xs font-bold backdrop-blur-xs inline-flex items-center gap-1.5 font-mono-num"
                    >
                      <Images className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{images.length} صور</span>
                    </span>
                  )}
                </button>

                {/* 3. Post Action Toolbar: Availability Toggle + Pin / Edit / Delete */}
                <div className="px-3.5 py-3">
                  {isConfirmingDelete ? (
                    <div
                      data-testid={`merchant-delete-confirm-${product.id}`}
                      className="flex items-center justify-between gap-2 py-1"
                    >
                      <span className="text-xs sm:text-sm font-bold text-red-600 dark:text-red-400">
                        تأكيد حذف المنتج نهائياً؟
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-testid={`merchant-confirm-delete-btn-${product.id}`}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteProduct(product.id);
                          }}
                          className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer transition-colors"
                        >
                          حذف نهائي
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {/* Availability Switch Row */}
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isAvailable}
                            aria-label={`تغيير توفر ${product.name}`}
                            data-testid={`merchant-product-stock-toggle-${product.id}`}
                            onClick={() => onToggleProductAvailability(product, !isAvailable)}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D63D8] focus-visible:ring-offset-1 ${
                              isAvailable
                                ? 'bg-emerald-500'
                                : 'bg-slate-300 dark:bg-slate-700'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                                isAvailable ? '-translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                          <span
                            data-testid={`merchant-product-stock-label-${product.id}`}
                            className={`text-xs font-extrabold whitespace-nowrap ${
                              isAvailable
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {isAvailable ? 'متوفر للطلب' : 'نفذت الكمية'}
                          </span>
                        </div>

                        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 whitespace-nowrap">
                          {isAvailable ? 'ظاهر للزبائن' : 'مخفي عن الشراء'}
                        </span>
                      </div>

                      {/* Facebook-Style 3-Action Bar: Pin / Edit / Delete */}
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          data-testid={`merchant-pin-product-btn-${product.id}`}
                          aria-pressed={isPinned}
                          onClick={() => onToggleProductPin(product, !isPinned)}
                          aria-label={
                            isPinned ? `إلغاء تثبيت ${product.name}` : `تثبيت ${product.name}`
                          }
                          className={`h-10 px-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                            isPinned
                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:hover:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800/70'
                              : 'bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-800 dark:bg-slate-800 dark:hover:bg-amber-950/40 dark:text-slate-200 dark:hover:text-amber-300'
                          }`}
                        >
                          {isPinned ? (
                            <PinOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{isPinned ? 'إلغاء التثبيت' : 'تثبيت'}</span>
                        </button>

                        <button
                          type="button"
                          data-testid={`merchant-edit-product-btn-${product.id}`}
                          onClick={() => onEditProduct(product)}
                          aria-label={`تعديل ${product.name}`}
                          className="h-10 px-2 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#1D63D8] dark:bg-slate-800 dark:hover:bg-blue-950/60 dark:text-slate-200 dark:hover:text-[#60A5FA] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>تعديل</span>
                        </button>

                        <button
                          type="button"
                          data-testid={`merchant-delete-product-btn-${product.id}`}
                          onClick={() => setConfirmDeleteId(product.id)}
                          aria-label={`حذف ${product.name}`}
                          className="h-10 px-2 rounded-xl bg-red-50/80 hover:bg-red-100 text-red-600 dark:bg-red-950/40 dark:hover:bg-red-950/80 dark:text-red-400 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
