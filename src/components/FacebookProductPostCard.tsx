import { useState } from 'react';
import {
  BadgeCheck,
  Film,
  Images,
  MessageSquareText,
  Play,
  Plus,
  ShoppingBag,
  Star,
} from 'lucide-react';
import type { Merchant, Product, ProductReview } from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import { formatProductCategoryWithSubLabel } from '../utils/clothingSubCategories';
import { formatIQD, isMerchantAcceptingOrders } from '../utils/marketplace';
import { computeProductRatingStats } from '../utils/productReviews';
import {
  formatMediaCountArabic,
  getFacebookCollageLayout,
  getProductMediaImages,
} from '../utils/productPostMedia';
import { ResilientImage } from './ResilientImage';

interface FacebookProductPostCardProps {
  product: Product;
  merchant?: Merchant;
  productReviews?: ProductReview[];
  /** When true (e.g. merchant's own published posts view), shows customer-facing post preview with gallery inspection */
  previewMode?: boolean;
  /** When true, hides order/add-to-cart actions and only shows gallery inspection */
  browseOnly?: boolean;
  /** Show customer review comments below the post action bar */
  showReviews?: boolean;
  onOpenStore?: (merchantId: string) => void;
  onOpenGallery: (product: Product, initialSlide?: 'video' | number) => void;
  onOrderProduct?: (product: Product, goToCart: boolean) => void;
  onPreviewOrderClick?: (product: Product) => void;
}

export function FacebookProductPostCard({
  product,
  merchant,
  productReviews = [],
  previewMode = false,
  browseOnly = false,
  showReviews = false,
  onOpenStore,
  onOpenGallery,
  onOrderProduct,
  onPreviewOrderClick,
}: FacebookProductPostCardProps) {
  const [reviewsExpanded, setReviewsExpanded] = useState(false);

  const availability = isMerchantAcceptingOrders(merchant);
  const effectiveCategory = product.category ?? merchant?.category ?? 'supermarket';
  const baseCategoryLabel =
    CATEGORIES.find((c) => c.id === effectiveCategory)?.label ?? effectiveCategory;
  const categoryLabel = formatProductCategoryWithSubLabel(
    baseCategoryLabel,
    effectiveCategory,
    product.subCategory
  );
  const images = getProductMediaImages(product);
  const collage = getFacebookCollageLayout(images);
  const hasVideo = Boolean(product.videoUrl);
  const mediaSummary = formatMediaCountArabic(collage.totalCount, hasVideo);
  const ratingStats = computeProductRatingStats(product.id, productReviews);
  const visibleReviews = reviewsExpanded
    ? ratingStats.reviews
    : ratingStats.reviews.slice(0, 2);

  const storeName = merchant?.storeName ?? 'متجر الشوملي';
  const storeAvatar = merchant?.image ?? product.image;

  return (
    <article
      data-testid={`fb-product-post-${product.id}`}
      className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col justify-between min-w-0"
    >
      <div className="min-w-0">
        {/* 1. Facebook Post Author Header */}
        <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {onOpenStore && merchant ? (
              <button
                type="button"
                onClick={() => onOpenStore(merchant.id)}
                aria-label={`زيارة متجر ${storeName}`}
                className="w-10 h-10 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer"
              >
                <ResilientImage
                  src={storeAvatar}
                  alt={storeName}
                  className="w-full h-full object-cover"
                />
              </button>
            ) : (
              <div className="w-10 h-10 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                <ResilientImage
                  src={storeAvatar}
                  alt={storeName}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1 min-w-0">
                {onOpenStore && merchant ? (
                  <button
                    type="button"
                    onClick={() => onOpenStore(merchant.id)}
                    className="shomali-card-title font-extrabold text-slate-900 dark:text-white hover:text-[#1D63D8] dark:hover:text-[#60A5FA] hover:underline truncate cursor-pointer text-right"
                  >
                    {storeName}
                  </button>
                ) : (
                  <span className="shomali-card-title font-extrabold text-slate-900 dark:text-white truncate">
                    {storeName}
                  </span>
                )}
                <BadgeCheck
                  className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0"
                  aria-hidden="true"
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 shomali-subtext text-slate-500 dark:text-slate-400">
                <span>{categoryLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{mediaSummary}</span>
                {!availability.open && !previewMode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-red-600 dark:text-red-400 font-bold">مغلق حالياً</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <span
            data-testid={`fb-post-price-${product.id}`}
            className="shomali-price font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num shrink-0"
          >
            {formatIQD(product.price)}
          </span>
        </div>

        {/* 2. Post Text Caption (Product Title + Description + Clean Unboxed Rating) */}
        <div className="px-4 pb-3 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="shomali-card-title font-extrabold text-slate-900 dark:text-white break-words">
              {product.name}
            </h3>
            {ratingStats.reviewCount > 0 && (
              <span className="inline-flex items-center gap-1 shomali-subtext font-bold text-amber-700 dark:text-[#F5D076] shrink-0">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                <span className="font-mono-num">{ratingStats.averageRating.toFixed(1)}</span>
                <span className="text-slate-500 dark:text-slate-400 font-normal">
                  ({ratingStats.reviewCount})
                </span>
              </span>
            )}
          </div>
          {product.description && (
            <p className="shomali-body text-slate-600 dark:text-slate-300 leading-relaxed break-words">
              {product.description}
            </p>
          )}
        </div>

        {/* 3. Facebook-Style Interactive Media Collage (1 / 2 / 3 / 4+ tiles) */}
        <div
          data-testid={`fb-post-media-${product.id}`}
          data-collage-layout={collage.layout}
          className="relative bg-slate-100 dark:bg-slate-900 border-y border-slate-100 dark:border-slate-800"
        >
          {collage.layout === 'single' && (
            <button
              type="button"
              data-testid={`fb-post-media-tile-${product.id}-0`}
              onClick={() => onOpenGallery(product, 0)}
              aria-label={`عرض صور وفيديو ${product.name}`}
              className="relative w-full aspect-[16/10] overflow-hidden block cursor-pointer group"
            >
              <ResilientImage
                src={collage.visibleImages[0] ?? product.image}
                alt={product.name}
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
              />
            </button>
          )}

          {collage.layout === 'double' && (
            <div className="grid grid-cols-2 gap-1 aspect-[16/10]">
              {collage.visibleImages.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl.slice(0, 24)}-${idx}`}
                  type="button"
                  data-testid={`fb-post-media-tile-${product.id}-${idx}`}
                  onClick={() => onOpenGallery(product, idx)}
                  aria-label={`عرض صورة ${idx + 1} من ${product.name}`}
                  className="relative w-full h-full overflow-hidden block cursor-pointer group"
                >
                  <ResilientImage
                    src={imgUrl}
                    alt={`${product.name} - صورة ${idx + 1}`}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </button>
              ))}
            </div>
          )}

          {collage.layout === 'triple' && (
            <div className="grid grid-cols-2 grid-rows-2 gap-1 aspect-[16/10]">
              {collage.visibleImages.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl.slice(0, 24)}-${idx}`}
                  type="button"
                  data-testid={`fb-post-media-tile-${product.id}-${idx}`}
                  onClick={() => onOpenGallery(product, idx)}
                  aria-label={`عرض صورة ${idx + 1} من ${product.name}`}
                  className={`relative w-full h-full overflow-hidden block cursor-pointer group ${
                    idx === 0 ? 'row-span-2' : ''
                  }`}
                >
                  <ResilientImage
                    src={imgUrl}
                    alt={`${product.name} - صورة ${idx + 1}`}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </button>
              ))}
            </div>
          )}

          {collage.layout === 'quad' && (
            <div className="grid grid-cols-2 grid-rows-2 gap-1 aspect-[16/10]">
              {collage.visibleImages.map((imgUrl, idx) => {
                const showMoreOverlay = idx === 3 && collage.overflowCount > 0;
                return (
                  <button
                    key={`${imgUrl.slice(0, 24)}-${idx}`}
                    type="button"
                    data-testid={`fb-post-media-tile-${product.id}-${idx}`}
                    onClick={() => onOpenGallery(product, idx)}
                    aria-label={
                      showMoreOverlay
                        ? `عرض ${collage.overflowCount} صور إضافية من ${product.name}`
                        : `عرض صورة ${idx + 1} من ${product.name}`
                    }
                    className="relative w-full h-full overflow-hidden block cursor-pointer group"
                  >
                    <ResilientImage
                      src={imgUrl}
                      alt={`${product.name} - صورة ${idx + 1}`}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    {showMoreOverlay && (
                      <span
                        data-testid={`fb-post-overflow-${product.id}`}
                        className="absolute inset-0 bg-slate-950/60 flex items-center justify-center text-white text-xl sm:text-2xl font-extrabold font-mono-num"
                      >
                        +{collage.overflowCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Video Quick-Play Button Overlay when Product Has Video */}
          {hasVideo && (
            <button
              type="button"
              data-testid={`fb-post-video-btn-${product.id}`}
              onClick={() => onOpenGallery(product, 'video')}
              aria-label={`تشغيل فيديو ${product.name}`}
              className="absolute bottom-2.5 right-2.5 h-9 px-3 rounded-xl bg-slate-950/80 hover:bg-[#1D63D8] text-white shomali-badge font-extrabold inline-flex items-center gap-1.5 cursor-pointer backdrop-blur-xs shadow-sm transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
              <span>
                تشغيل الفيديو
                {product.videoDurationSec ? ` (${Math.ceil(product.videoDurationSec)}ث)` : ''}
              </span>
            </button>
          )}
        </div>
      </div>

      <div>
        {/* 4. Facebook-Style Post Action Bar */}
        <div className="px-3.5 py-3 flex items-center gap-2">
          {browseOnly ? (
            <button
              type="button"
              onClick={() => onOpenGallery(product, 0)}
              className="flex-1 h-11 px-3 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 text-[#1D63D8] dark:text-[#60A5FA] font-extrabold shomali-btn whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Images className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>معاينة الصور والتفاصيل</span>
            </button>
          ) : previewMode ? (
            <>
              <button
                type="button"
                data-testid={`fb-post-order-btn-${product.id}`}
                onClick={() =>
                  onPreviewOrderClick
                    ? onPreviewOrderClick(product)
                    : onOpenGallery(product, 0)
                }
                className="flex-1 h-11 px-3 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold shomali-btn whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>اطلب الآن</span>
              </button>
              <button
                type="button"
                data-testid={`fb-post-gallery-btn-${product.id}`}
                onClick={() => onOpenGallery(product, 0)}
                className="h-11 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-extrabold shomali-btn whitespace-nowrap flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                {hasVideo ? (
                  <Film className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                ) : (
                  <Images className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                )}
                <span>عرض الصور</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-testid={`fb-post-order-btn-${product.id}`}
                disabled={!availability.open}
                onClick={() => onOrderProduct?.(product, true)}
                className={`flex-1 h-11 px-3 rounded-xl font-extrabold shomali-btn whitespace-nowrap flex items-center justify-center gap-1.5 transition-all ${
                  availability.open
                    ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white cursor-pointer shadow-xs'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                }`}
              >
                <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{availability.open ? 'اطلب الآن' : 'المتجر مغلق حالياً'}</span>
              </button>

              <button
                type="button"
                data-testid={`fb-post-gallery-btn-${product.id}`}
                onClick={() => onOpenGallery(product, 0)}
                aria-label={`عرض صور وتفاصيل ${product.name}`}
                className="h-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-extrabold shomali-btn whitespace-nowrap flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                <Images className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                <span className="hidden min-[380px]:inline">عرض الصور</span>
              </button>

              <button
                type="button"
                data-testid={`fb-post-add-cart-btn-${product.id}`}
                disabled={!availability.open}
                onClick={() => onOrderProduct?.(product, false)}
                aria-label={`أضف ${product.name} إلى السلة`}
                title="أضف للسلة"
                className={`h-11 w-11 rounded-xl border font-extrabold flex items-center justify-center shrink-0 transition-colors ${
                  availability.open
                    ? 'bg-blue-50 hover:bg-blue-100 text-[#1D63D8] border-blue-200 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 dark:text-[#60A5FA] dark:border-blue-800/80 cursor-pointer'
                    : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 cursor-not-allowed'
                }`}
              >
                <Plus className="w-5 h-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {/* 5. Optional Customer Reviews & Comments Footer */}
        {showReviews && ratingStats.reviewCount > 0 && (
          <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 shomali-subtext">
              <span className="font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <MessageSquareText className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>تعليقات الزبائن ({ratingStats.reviewCount})</span>
              </span>
              <span className="font-bold text-amber-700 dark:text-[#F5D076]">
                متوسط التقييم: {ratingStats.averageRating.toFixed(1)} / 5
              </span>
            </div>

            <div className="space-y-2">
              {visibleReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-xl bg-white dark:bg-[#11192C] border border-slate-200 dark:border-slate-800 px-3 py-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 shomali-subtext">
                    <span className="font-extrabold text-slate-900 dark:text-white">
                      {rev.customerName}
                    </span>
                    <span className="inline-flex items-center gap-0.5 shomali-badge font-extrabold text-amber-700 dark:text-[#F5D076]">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                      {rev.rating}
                    </span>
                  </div>
                  <p className="shomali-subtext text-slate-600 dark:text-slate-300">
                    {rev.comment}
                  </p>
                </div>
              ))}
            </div>

            {ratingStats.reviewCount > 2 && (
              <button
                type="button"
                onClick={() => setReviewsExpanded((prev) => !prev)}
                className="shomali-subtext font-extrabold text-[#1D63D8] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                {reviewsExpanded
                  ? 'إخفاء التعليقات الإضافية'
                  : `عرض جميع التعليقات (${ratingStats.reviewCount})`}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
