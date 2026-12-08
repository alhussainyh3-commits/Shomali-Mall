import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clapperboard,
  ClipboardList,
  FileText,
  Info,
  Lock,
  MapPin,
  Phone,
  Pill,
  Search,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Tag,
  User,
  X,
} from 'lucide-react';
import type { AppState, Merchant, Product, ProductReview } from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import { isMerchantAcceptingOrders } from '../utils/marketplace';
import { getVisibleProductReels } from '../utils/reels';
import {
  buildStoreSharePayload,
  filterStoreProducts,
  getStoreQuickOrderBannerConfig,
} from '../utils/storePage';
import { SHARE_PREPARING_MESSAGE } from '../utils/shareLinks';
import { useModalTransition } from '../hooks/useModalTransition';
import { ResilientImage } from './ResilientImage';
import { StoreProductGridCard } from './StoreProductGridCard';
import { ReelsView } from './ReelsView';
import { ShareFeedbackToast } from './ShareFeedbackToast';

interface StoreProfileViewProps {
  merchant: Merchant;
  products: Product[];
  productReviews: ProductReview[];
  state?: AppState;
  currentUserId?: string;
  authenticatedMerchant?: Merchant | null;
  browseOnly?: boolean;
  isOwnStore?: boolean;
  onBack: () => void;
  onOrderProduct?: (product: Product, goToCart: boolean) => void;
  onOpenGallery: (product: Product, initialSlide?: 'video' | number) => void;
  onToggleReelLike?: (reelId: string, userId: string) => void;
  onDeleteReel?: (reelId: string, merchantId: string) => void;
  onOpenPrescriptionOrder?: () => void;
  onOpenGroceryListOrder?: () => void;
}

export function StoreProfileView({
  merchant,
  products,
  productReviews,
  state,
  currentUserId = '',
  authenticatedMerchant = null,
  browseOnly = false,
  isOwnStore = false,
  onBack,
  onOrderProduct,
  onOpenGallery,
  onToggleReelLike,
  onDeleteReel,
  onOpenPrescriptionOrder,
  onOpenGroceryListOrder,
}: StoreProfileViewProps) {
  const [pageTab, setPageTab] = useState<'posts' | 'reels' | 'about'>('posts');
  const [searchQuery, setSearchQuery] = useState('');
  const [shareFeedback, setShareFeedback] = useState(false);
  const [productShareToast, setProductShareToast] = useState<{
    message: string;
    isLoading?: boolean;
  } | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const productShareTimerRef = useRef<number | null>(null);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(max-width: 767px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    setPageTab('posts');
    setSearchQuery('');
    setShareFeedback(false);
  }, [merchant.id]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
      if (productShareTimerRef.current !== null) {
        window.clearTimeout(productShareTimerRef.current);
      }
    };
  }, []);

  const showProductShareToast = (message: string) => {
    setProductShareToast({ message, isLoading: false });
    if (productShareTimerRef.current !== null) {
      window.clearTimeout(productShareTimerRef.current);
    }
    productShareTimerRef.current = window.setTimeout(() => {
      setProductShareToast(null);
    }, 2400);
  };

  const handleProductSharePreparing = (isPreparing: boolean) => {
    if (isPreparing) {
      if (productShareTimerRef.current !== null) {
        window.clearTimeout(productShareTimerRef.current);
      }
      setProductShareToast({ message: SHARE_PREPARING_MESSAGE, isLoading: true });
    } else {
      setProductShareToast((prev) => (prev?.isLoading ? null : prev));
    }
  };

  const { requestClose, sheetClass } = useModalTransition({
    onClose: onBack,
    lockScroll: isMobileViewport,
    closeOnEscape: false,
  });

  const availability = isMerchantAcceptingOrders(merchant);
  const categoryLabel =
    CATEGORIES.find((c) => c.id === merchant.category)?.label ?? merchant.category;
  const visibleProducts = !availability.open && !isOwnStore ? [] : products;

  const filteredProducts = useMemo(
    () => filterStoreProducts(visibleProducts, searchQuery),
    [visibleProducts, searchQuery]
  );

  const storeReelsCount = useMemo(() => {
    if (!state) return 0;
    if (!availability.open && !isOwnStore) return 0;
    return getVisibleProductReels(state, { merchantId: merchant.id }).length;
  }, [state, merchant.id, availability.open, isOwnStore]);

  const quickOrderBanner = useMemo(() => {
    if (browseOnly) return null;
    const config = getStoreQuickOrderBannerConfig(merchant, availability.open);
    if (!config) return null;
    if (config.kind === 'pharmacy' && !onOpenPrescriptionOrder) return null;
    if ((config.kind === 'market' || config.kind === 'produce') && !onOpenGroceryListOrder) {
      return null;
    }
    return config;
  }, [merchant, availability.open, browseOnly, onOpenGroceryListOrder, onOpenPrescriptionOrder]);

  const handleShareStore = async () => {
    const payload = buildStoreSharePayload(merchant);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(payload);
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${payload.title}\n${payload.text}\n${payload.url}`);
      }
    } catch {
      // User dismissed share sheet or clipboard unavailable — show silent non-blocking confirmation only on copy/fallback
    }
    setShareFeedback(true);
    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
    }
    shareTimerRef.current = window.setTimeout(() => {
      setShareFeedback(false);
    }, 1800);
  };

  const handleQuickOrderAction = () => {
    if (!quickOrderBanner || !availability.open) return;
    if (quickOrderBanner.kind === 'pharmacy') {
      onOpenPrescriptionOrder?.();
    } else {
      onOpenGroceryListOrder?.();
    }
  };

  const categoryDetailText =
    merchant.storeType && merchant.storeType.trim() !== categoryLabel.trim()
      ? `${categoryLabel} · ${merchant.storeType}`
      : categoryLabel;

  return (
    <section
      data-testid="store-profile-view"
      aria-label={`صفحة متجر ${merchant.storeName}`}
      className={`fixed inset-0 z-[55] w-full h-[100dvh] overflow-y-auto overscroll-contain bg-[#F6F8FC] dark:bg-[#0B1120] md:static md:inset-auto md:z-auto md:w-auto md:h-auto md:overflow-visible md:bg-transparent md:dark:bg-transparent ${
        isMobileViewport ? sheetClass : ''
      }`}
    >
      {/* Sticky Top Navigation Strip (Back + Store Name + Single Status Label + Share Button) */}
      <div
        data-testid="store-profile-sticky-header"
        className="sticky top-0 z-30 px-3 sm:px-4 md:px-0 py-2 md:py-0 md:mb-4 bg-white/95 dark:bg-[#11192C]/95 md:bg-transparent md:dark:bg-transparent backdrop-blur-md md:backdrop-blur-none border-b border-slate-200/80 dark:border-slate-800 md:border-b-0 flex items-center justify-between gap-2"
      >
        <button
          type="button"
          onClick={isMobileViewport ? requestClose : onBack}
          aria-label="الرجوع للسوق"
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl bg-slate-100 md:bg-white dark:bg-slate-800 md:dark:bg-[#11192C] border border-slate-200/90 dark:border-slate-700 md:dark:border-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm cursor-pointer min-h-[40px] shrink-0 transition-colors whitespace-nowrap"
        >
          <ArrowRight className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
          <span className="sm:hidden">رجوع</span>
          <span className="hidden sm:inline">الرجوع للسوق</span>
        </button>

        <span className="md:hidden flex-1 min-w-0 text-center text-sm font-extrabold text-slate-900 dark:text-white truncate">
          {merchant.storeName}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            data-testid="store-top-status-badge"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap ${
              availability.open
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200/90 dark:border-emerald-800'
                : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200/90 dark:border-red-800'
            }`}
          >
            <span>{availability.statusLabel}</span>
          </span>

          <button
            type="button"
            data-testid="store-share-btn"
            onClick={handleShareStore}
            aria-label={shareFeedback ? 'تم نسخ رابط المتجر' : `مشاركة متجر ${merchant.storeName}`}
            title={shareFeedback ? 'تم نسخ رابط المتجر' : 'مشاركة المتجر'}
            className={`min-w-[40px] min-h-[40px] px-2.5 rounded-xl border flex items-center justify-center gap-1 text-xs font-bold cursor-pointer transition-colors shrink-0 ${
              shareFeedback
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 md:bg-white dark:bg-slate-800 md:dark:bg-[#11192C] border-slate-200/90 dark:border-slate-700 md:dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:text-[#1D63D8] dark:hover:text-[#60A5FA] hover:bg-blue-50 dark:hover:bg-slate-700'
            }`}
          >
            {shareFeedback ? (
              <>
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline whitespace-nowrap">تم النسخ</span>
              </>
            ) : (
              <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="px-3 sm:px-4 md:px-0 pt-3 md:pt-0 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:pb-0 space-y-4">
        {browseOnly && (
          <div
            role="status"
            className="rounded-2xl border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-xs sm:text-sm font-bold text-[#1D63D8] dark:text-[#60A5FA]"
          >
            {isOwnStore
              ? 'معاينة صفحة متجرك الحالية كما يراها الزبائن والتجار في شوملي مول'
              : `تصفح صفحة متجر "${merchant.storeName}" للاطلاع على الأسعار والمنتجات وتقييمات الزبائن`}
          </div>
        )}

        {/* Compact & Clean Store Header */}
        <div
          data-testid="store-compact-header"
          className="bg-white dark:bg-[#11192C] rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden"
        >
          {/* Slimmer Cover Banner */}
          <div className="relative h-28 sm:h-36 bg-slate-900 overflow-hidden">
            <ResilientImage
              src={merchant.image}
              alt={`غلاف ${merchant.storeName}`}
              className="w-full h-full object-cover opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
          </div>

          {/* Compact Store Identity Row (No Big Green Status Card, No Floating Bio) */}
          <div className="px-4 sm:px-5 pb-4">
            <div className="flex items-end gap-3 -mt-8 sm:-mt-10 relative z-10">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-[3px] border-white dark:border-[#11192C] overflow-hidden bg-white dark:bg-slate-900 shadow-md shrink-0">
                <ResilientImage
                  src={merchant.image}
                  alt={merchant.storeName}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="min-w-0 flex-1 pt-8 sm:pt-10">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                    {merchant.storeName}
                  </h1>
                  <BadgeCheck
                    className="w-4 h-4 sm:w-5 sm:h-5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0"
                    aria-label="متجر موثق في شوملي مول"
                  />
                </div>

                {/* Unboxed Clean Metadata Row */}
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                    <Star
                      className="w-3.5 h-3.5 fill-amber-400 text-amber-500 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{merchant.rating.toFixed(1)}</span>
                    <span className="text-slate-400 dark:text-slate-500 font-medium">
                      ({merchant.ratingCount})
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    {categoryLabel}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 truncate max-w-full">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">{merchant.address}</span>
                  </span>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Tabs + Compact In-Store Search Bar */}
        <div
          data-testid="store-profile-sticky-controls"
          className="sticky top-[57px] md:top-2 z-20 bg-[#F6F8FC]/95 dark:bg-[#0B1120]/95 backdrop-blur-md py-1.5 -mx-1 px-1 space-y-2"
        >
          {/* Compact Segmented Tabs */}
          <div
            role="tablist"
            aria-label="أقسام صفحة المتجر"
            className={`grid ${
              state ? 'grid-cols-3' : 'grid-cols-2'
            } gap-1 p-1 rounded-2xl bg-white dark:bg-[#11192C] border border-slate-200/90 dark:border-slate-800 shadow-xs`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={pageTab === 'posts'}
              data-testid="store-profile-tab-posts"
              onClick={() => setPageTab('posts')}
              className={`h-9 sm:h-10 px-2 rounded-xl text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                pageTab === 'posts'
                  ? 'bg-[#1D63D8] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>المنتجات ({visibleProducts.length})</span>
            </button>

            {state && (
              <button
                type="button"
                role="tab"
                aria-selected={pageTab === 'reels'}
                data-testid="store-profile-tab-reels"
                onClick={() => setPageTab('reels')}
                className={`h-9 sm:h-10 px-2 rounded-xl text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                  pageTab === 'reels'
                    ? 'bg-[#1D63D8] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <Clapperboard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>ريلز ({storeReelsCount})</span>
              </button>
            )}

            <button
              type="button"
              role="tab"
              aria-selected={pageTab === 'about'}
              data-testid="store-profile-tab-about"
              onClick={() => setPageTab('about')}
              className={`h-9 sm:h-10 px-2 rounded-xl text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                pageTab === 'about'
                  ? 'bg-[#1D63D8] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
              }`}
            >
              <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>حول المتجر</span>
            </button>
          </div>

          {/* Compact In-Store Search Bar (Shown in Products Tab) */}
          {pageTab === 'posts' && visibleProducts.length > 0 && (
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="store-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={`البحث داخل متجر ${merchant.storeName}`}
                placeholder={`ابحث داخل ${merchant.storeName}...`}
                className="w-full h-10 pr-10 pl-9 rounded-xl bg-white dark:bg-[#11192C] border border-slate-200/90 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/10 focus:outline-none transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  data-testid="store-search-clear-btn"
                  onClick={() => setSearchQuery('')}
                  aria-label="مسح البحث داخل المتجر"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Closed Store Warning Banner */}
        {!availability.open && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/40 px-4 py-3 flex items-start gap-2.5 text-red-900 dark:text-red-200"
          >
            <Lock className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-extrabold">المتجر مغلق حالياً — الطلبات متوقفة</p>
              <p className="text-xs leading-relaxed opacity-90">
                {availability.reason}. لا تظهر منتجات هذا المتجر للزبائن حتى يعيد التاجر فتح المتجر.
              </p>
            </div>
          </div>
        )}

        {/* Tab 1: Products (Compact Quick-Order Banner + 2-Column Modern Grid) */}
        {pageTab === 'posts' ? (
          <div className="space-y-3.5">
            {/* Compact Single-Row Quick-Order Banner (Products Tab Only) */}
            {quickOrderBanner && (
              <div
                data-testid="store-profile-quick-order-box"
                className="rounded-2xl border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/30 px-3 py-2.5 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    {quickOrderBanner.kind === 'pharmacy' ? (
                      <Pill className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <ClipboardList className="w-4 h-4" aria-hidden="true" />
                    )}
                  </div>
                  <span className="text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-white leading-snug line-clamp-2">
                    {quickOrderBanner.title}
                  </span>
                </div>

                <button
                  type="button"
                  data-testid={quickOrderBanner.testId}
                  disabled={!availability.open}
                  onClick={handleQuickOrderAction}
                  className={`h-8 sm:h-9 px-3 rounded-xl font-extrabold text-xs whitespace-nowrap inline-flex items-center justify-center gap-1 shrink-0 transition-all ${
                    availability.open
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {quickOrderBanner.kind === 'pharmacy' ? (
                    <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : null}
                  <span>{quickOrderBanner.buttonLabel}</span>
                </button>
              </div>
            )}

            {visibleProducts.length === 0 ? (
              <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
                <Store className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
                <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                  {!availability.open && !isOwnStore
                    ? 'المتجر مغلق حالياً — لا تظهر منتجاته للزبائن حتى يفتح المتجر.'
                    : 'لم يقم هذا المتجر بنشر منتجات حتى الآن.'}
                </p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div
                data-testid="store-search-empty"
                className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2.5"
              >
                <Search className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  لا توجد منتجات تطابق «{searchQuery.trim()}»
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold cursor-pointer transition-colors"
                >
                  عرض جميع المنتجات
                </button>
              </div>
            ) : (
              <div
                data-testid="store-products-grid"
                className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4"
              >
                {filteredProducts.map((product) => (
                  <StoreProductGridCard
                    key={product.id}
                    product={product}
                    merchantName={merchant.storeName}
                    productReviews={productReviews}
                    availabilityOpen={availability.open}
                    browseOnly={browseOnly}
                    onOpenDetails={(prod) => onOpenGallery(prod, 0)}
                    onQuickAdd={
                      onOrderProduct ? (prod) => onOrderProduct(prod, false) : undefined
                    }
                    onShareFeedback={showProductShareToast}
                    onSharePreparingChange={handleProductSharePreparing}
                  />
                ))}
              </div>
            )}
          </div>
        ) : pageTab === 'reels' && state ? (
          !availability.open && !isOwnStore ? (
            <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <Clapperboard className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                المتجر مغلق حالياً — لا تظهر فيديوهات الريلز حتى يعيد التاجر فتح المتجر.
              </p>
            </div>
          ) : (
            <div data-testid="store-profile-reels-panel">
              <ReelsView
                state={state}
                currentUserId={currentUserId}
                authenticatedMerchant={authenticatedMerchant}
                filterMerchantId={merchant.id}
                hideHeader
                showPublishActions={false}
                slideHeaderTitle={`ريلز ${merchant.storeName}`}
                emptyTitle="لا توجد فيديوهات ريلز في هذا المتجر حالياً"
                emptyDescription="عند قيام صاحب المتجر بنشر فيديوهات ريلز لمنتجاته ستظهر هنا."
                onToggleLike={onToggleReelLike ?? (() => {})}
                onViewProduct={(prod) => onOpenGallery(prod, 0)}
                onOrderProductNow={(prod) => onOrderProduct?.(prod, true)}
                onDeleteReel={onDeleteReel}
              />
            </div>
          )
        ) : (
          /* Tab 3: Clean Unified About Store Card */
          <div
            data-testid="store-about-card"
            className="bg-white dark:bg-[#11192C] rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                معلومات المتجر
              </h2>
            </div>

            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {merchant.bio && (
                <div className="px-4 sm:px-5 py-3.5 flex items-start gap-3">
                  <Info
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <dt className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      نبذة عن المتجر
                    </dt>
                    <dd className="mt-0.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                      {merchant.bio}
                    </dd>
                  </div>
                </div>
              )}

              {/* Status */}
              <div className="px-4 sm:px-5 py-3.5 flex items-start gap-3">
                {availability.open ? (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Lock
                    className="w-4 h-4 text-red-500 dark:text-red-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    الحالة
                  </dt>
                  <dd
                    className={`mt-0.5 text-xs sm:text-sm font-extrabold ${
                      availability.open
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {availability.statusLabel}
                  </dd>
                  {!availability.open && availability.reason && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {availability.reason}
                    </p>
                  )}
                </div>
              </div>

              {/* Address */}
              <div className="px-4 sm:px-5 py-3.5 flex items-start gap-3">
                <MapPin
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    العنوان
                  </dt>
                  <dd className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    {merchant.address}
                  </dd>
                </div>
              </div>

              {/* Category */}
              <div className="px-4 sm:px-5 py-3.5 flex items-start gap-3">
                <Tag
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    القسم
                  </dt>
                  <dd className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    {categoryDetailText}
                  </dd>
                </div>
              </div>

              {/* Owner */}
              <div className="px-4 sm:px-5 py-3.5 flex items-start gap-3">
                <User
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    صاحب المتجر
                  </dt>
                  <dd className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    {merchant.ownerName}
                  </dd>
                </div>
              </div>

              {/* Contact Policy */}
              <div className="px-4 sm:px-5 py-3.5 flex items-start gap-3">
                {isOwnStore ? (
                  <Phone
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldCheck
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    سياسة التواصل
                  </dt>
                  <dd
                    className={`mt-0.5 text-xs sm:text-sm font-bold ${
                      isOwnStore
                        ? 'text-[#1D63D8] dark:text-[#60A5FA] font-mono-num'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {isOwnStore ? merchant.phone : 'التواصل عبر التطبيق فقط (رقم التاجر محمي)'}
                  </dd>
                </div>
              </div>
            </dl>
          </div>
        )}
      </div>
      <ShareFeedbackToast
        message={productShareToast?.message ?? null}
        isLoading={productShareToast?.isLoading}
      />
    </section>
  );
}
