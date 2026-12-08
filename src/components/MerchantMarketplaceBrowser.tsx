import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  Film,
  Images,
  MapPin,
  Package,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  X,
} from 'lucide-react';
import { CategoryIcon, getCategoryButtonColorClasses } from './CategoryIcon';
import type {
  AppState,
  CartItem,
  CategoryId,
  ClothingSubCategoryFilter,
  Courier,
  GeoCoordinates,
  Merchant,
  OrderTrackingStep,
  PaymentMethod,
  Product,
} from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import {
  CLOTHING_CATEGORY_ID,
  CLOTHING_SUB_CATEGORY_TABS,
} from '../utils/clothingSubCategories';
import {
  filterMarketplace,
  formatIQD,
  getCourierPlacedOrders,
  getMerchantPlacedOrders,
  isMerchantAcceptingOrders,
  sortMerchantsForBrowser,
} from '../utils/marketplace';
import { computeProductRatingStats } from '../utils/productReviews';
import { ResilientImage } from './ResilientImage';
import { StoreProfileView } from './StoreProfileView';
import { ProductGalleryModal } from './ProductGalleryModal';
import { MerchantCartCheckout } from './MerchantCartCheckout';
import { OrderTrackingView } from './OrderTrackingView';

interface MerchantMarketplaceBrowserProps {
  state: AppState;
  currentMerchant?: Merchant;
  currentCourier?: Courier;
  cart: CartItem[];
  onAddToCart: (item: Omit<CartItem, 'quantity'>) => void;
  onUpdateCartQty: (id: string, delta: number) => void;
  onRemoveFromCart: (id: string) => void;
  onClearCart: () => void;
  onPlaceOrder: (payload: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    roadDistanceKmOverride?: number;
    buyerMerchantId?: string;
    buyerCourierId?: string;
    paymentMethod: PaymentMethod;
  }) => { ok: boolean; error?: string; orderId?: string };
  onUpdateOrderStep: (
    orderId: string,
    nextStep: Extract<OrderTrackingStep, 'at_store' | 'on_the_way' | 'delivered'>
  ) => void;
  onRateOrder: (orderId: string, merchantRating: number, courierRating: number) => void;
  onRateProduct: (payload: {
    orderId: string;
    productId: string;
    rating: number;
    comment: string;
  }) => { ok: boolean; error?: string };
  onBackToManage: () => void;
}

export function MerchantMarketplaceBrowser({
  state,
  currentMerchant,
  currentCourier,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onRemoveFromCart,
  onClearCart,
  onPlaceOrder,
  onUpdateOrderStep,
  onRateOrder,
  onRateProduct,
  onBackToManage,
}: MerchantMarketplaceBrowserProps) {
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('all');
  const [selectedClothingSubCategory, setSelectedClothingSubCategory] =
    useState<ClothingSubCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [subView, setSubView] = useState<'browse' | 'cart' | 'orders'>('browse');
  const [activeStoreId, setActiveStoreId] = useState<string | null>(null);
  const [activeTrackingOrderId, setActiveTrackingOrderId] = useState<string | null>(null);
  const [galleryProduct, setGalleryProduct] = useState<Product | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState('');
  const [cartNotice, setCartNotice] = useState('');

  const { merchants, products, productReviews } = state;

  const merchantMap = useMemo(
    () => new Map(merchants.map((m) => [m.id, m])),
    [merchants]
  );

  const { filteredProducts, approvedMerchants } = filterMarketplace({
    products,
    merchants,
    category: selectedCategory,
    subCategory:
      selectedCategory === CLOTHING_CATEGORY_ID ? selectedClothingSubCategory : 'all',
    query: searchQuery,
  });

  const sortedStores = sortMerchantsForBrowser(approvedMerchants, currentMerchant?.id);
  const otherStoresCount = currentMerchant
    ? sortedStores.filter((m) => m.id !== currentMerchant.id).length
    : sortedStores.length;
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const placedOrders = useMemo(
    () =>
      currentCourier
        ? getCourierPlacedOrders(state.orders, currentCourier.id)
        : currentMerchant
          ? getMerchantPlacedOrders(state.orders, currentMerchant.id)
          : [],
    [state.orders, currentMerchant, currentCourier]
  );

  const activeStore = activeStoreId
    ? merchants.find((m) => m.id === activeStoreId && m.status === 'approved') ?? null
    : null;

  const activeTrackingOrder = activeTrackingOrderId
    ? placedOrders.find((o) => o.id === activeTrackingOrderId) ?? null
    : null;

  const getCategoryLabel = (catId: Exclude<CategoryId, 'all'>) =>
    CATEGORIES.find((c) => c.id === catId)?.label ?? catId;

  const showFeedback = (msg: string) => {
    setFeedbackBanner(msg);
    window.setTimeout(() => {
      setFeedbackBanner((cur) => (cur === msg ? '' : cur));
    }, 3200);
  };

  const handleOrderProduct = (product: Product, goToCart = false) => {
    if (currentMerchant && product.merchantId === currentMerchant.id) {
      showFeedback('لا يمكنك الطلب من متجرك الحالي، يمكنك معاينة صفحتك فقط');
      return;
    }

    const targetMerchant = merchantMap.get(product.merchantId);
    const availability = isMerchantAcceptingOrders(targetMerchant);
    if (!availability.open) {
      showFeedback(availability.reason ?? 'هذا المتجر مغلق حالياً ولا يستقبل طلبات');
      return;
    }

    if (cart.length > 0 && cart[0].merchantId !== product.merchantId) {
      setCartNotice('السلة تحتوي منتجات من متجر آخر، أكمل الطلب أو أفرغ السلة أولاً.');
      setActiveStoreId(null);
      setSubView('cart');
      return;
    }

    setCartNotice('');
    onAddToCart({
      id: `prod-${product.id}`,
      sourceType: 'product',
      sourceId: product.id,
      merchantId: product.merchantId,
      name: product.name,
      price: product.price,
      image: product.image,
    });

    if (goToCart) {
      setActiveStoreId(null);
      setSubView('cart');
    } else {
      showFeedback(`تمت إضافة "${product.name}" إلى سلة المشتريات`);
    }
  };

  const galleryMerchant = galleryProduct
    ? merchantMap.get(galleryProduct.merchantId)
    : undefined;
  const galleryStoreAvailability = galleryMerchant
    ? isMerchantAcceptingOrders(galleryMerchant)
    : undefined;

  if (activeTrackingOrder) {
    const orderCourier =
      state.couriers.find((c) => c.id === activeTrackingOrder.courierId) ?? null;
    return (
      <OrderTrackingView
        order={activeTrackingOrder}
        courier={orderCourier}
        merchantCoords={
          merchants.find((m) => m.id === activeTrackingOrder.merchantId)?.coords
        }
        products={products}
        productReviews={productReviews}
        onBack={() => setActiveTrackingOrderId(null)}
        onUpdateOrderStep={onUpdateOrderStep}
        onRateOrder={onRateOrder}
        onRateProduct={onRateProduct}
      />
    );
  }

  if (subView === 'cart') {
    return (
      <MerchantCartCheckout
        cart={cart}
        merchants={merchants}
        currentMerchant={currentMerchant}
        currentCourier={currentCourier}
        settings={state.settings}
        initialError={cartNotice}
        onUpdateCartQty={onUpdateCartQty}
        onRemoveFromCart={onRemoveFromCart}
        onClearCart={() => {
          onClearCart();
          setCartNotice('');
        }}
        onBackToMarket={() => {
          setCartNotice('');
          setSubView('browse');
        }}
        onPlaceOrder={onPlaceOrder}
        onOrderSuccess={(orderId) => {
          setCartNotice('');
          setSubView('orders');
          setActiveTrackingOrderId(orderId);
          showFeedback('تم إرسال طلبك للمتجر بنجاح');
        }}
      />
    );
  }

  if (subView === 'orders') {
    return (
      <section aria-labelledby="merchant-sent-orders-heading" className="space-y-4">
        <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSubView('browse')}
                className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>الرجوع للسوق</span>
              </button>
              <h2
                id="merchant-sent-orders-heading"
                className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
              >
                <Package className="w-5 h-5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>
                  {currentCourier
                    ? `طلباتي من السوق (${placedOrders.length})`
                    : `طلباتي من المتاجر الأخرى (${placedOrders.length})`}
                </span>
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setSubView('cart')}
              className="h-9 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1D63D8] border border-blue-200 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 dark:text-[#60A5FA] dark:border-blue-800/80 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" aria-hidden="true" />
              <span>السلة ({cartCount})</span>
            </button>
          </div>

          {placedOrders.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Package className="w-11 h-11 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                {currentCourier
                  ? 'لم تقم بأي طلب من السوق حتى الآن.'
                  : 'لم تقم بأي طلب من المتاجر الأخرى حتى الآن.'}
              </p>
              <button
                type="button"
                onClick={() => setSubView('browse')}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs sm:text-sm cursor-pointer"
              >
                تصفح المتاجر والطلب الآن
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {placedOrders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                        {order.id}
                      </span>
                      <span>·</span>
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        {order.merchantName}
                      </span>
                      <span>·</span>
                      <span className="font-bold text-[#1D63D8] dark:text-[#60A5FA]">
                        {order.status === 'pending_courier'
                          ? 'بانتظار المندوب'
                          : order.status === 'at_store'
                            ? 'في المحل'
                            : order.status === 'on_the_way'
                              ? 'في الطريق'
                              : order.status === 'delivered'
                                ? 'تم التسليم'
                                : 'ملغي'}
                      </span>
                    </div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {order.items.map((i) => `${i.name} (×${i.quantity})`).join('، ')}
                    </p>
                    <p className="text-xs font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                      {formatIQD(order.total)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTrackingOrderId(order.id)}
                    className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs sm:text-sm cursor-pointer"
                  >
                    {order.status === 'delivered'
                      ? 'تقييم الطلب والمنتجات'
                      : 'تتبع الطلب على الخريطة'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }

  if (activeStore) {
    const storeProducts = products.filter((p) => p.merchantId === activeStore.id);
    const isOwn = Boolean(currentMerchant && activeStore.id === currentMerchant.id);
    return (
      <>
        {feedbackBanner && (
          <div
            role="status"
            className="mb-4 bg-emerald-600 text-white rounded-2xl p-3.5 flex items-center justify-between gap-2 font-bold text-xs sm:text-sm"
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{feedbackBanner}</span>
            </span>
            {cartCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveStoreId(null);
                  setSubView('cart');
                }}
                className="px-3 py-1 rounded-lg bg-white text-emerald-700 font-extrabold text-xs cursor-pointer shrink-0"
              >
                فتح السلة ({cartCount})
              </button>
            )}
          </div>
        )}

        <StoreProfileView
          merchant={activeStore}
          products={storeProducts}
          productReviews={productReviews}
          browseOnly={isOwn}
          isOwnStore={isOwn}
          onBack={() => setActiveStoreId(null)}
          onOrderProduct={isOwn ? undefined : handleOrderProduct}
          onOpenGallery={(product) => setGalleryProduct(product)}
        />

        {galleryProduct && (
          <ProductGalleryModal
            product={galleryProduct}
            merchant={galleryMerchant}
            merchantName={galleryMerchant?.storeName ?? 'متجر شوملي مول'}
            productReviews={productReviews}
            isStoreOpen={galleryStoreAvailability?.open ?? true}
            storeStatusLabel={galleryStoreAvailability?.statusLabel}
            closedReason={galleryStoreAvailability?.reason}
            browseOnly={Boolean(currentMerchant && galleryProduct.merchantId === currentMerchant.id)}
            onVisitStore={(merchantId) => {
              setGalleryProduct(null);
              setActiveStoreId(merchantId);
            }}
            onOrderNow={(p) => handleOrderProduct(p, true)}
            onAddToCart={(p) => handleOrderProduct(p, false)}
            onClose={() => setGalleryProduct(null)}
          />
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="merchant-market-heading" className="space-y-6">
      {feedbackBanner && (
        <div
          role="status"
          className="bg-emerald-600 text-white rounded-2xl p-3.5 flex items-center justify-between gap-2 font-bold text-xs sm:text-sm"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{feedbackBanner}</span>
          </span>
          {cartCount > 0 && (
            <button
              type="button"
              onClick={() => setSubView('cart')}
              className="px-3 py-1 rounded-lg bg-white text-emerald-700 font-extrabold text-xs cursor-pointer shrink-0"
            >
              إتمام الطلب ({cartCount})
            </button>
          )}
        </div>
      )}

      {/* Intro Banner + Cart/Orders Bar + Search + Categories */}
      <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
              <h2
              id="merchant-market-heading"
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
            >
              <Compass className="w-5 h-5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>
                {currentCourier
                  ? 'تصفح سوق شوملي مول والطلب من المتاجر'
                  : 'تصفح سوق شوملي مول والطلب من المتاجر الأخرى'}
              </span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              استكشف المتاجر، قارن الأسعار والتقييمات، واطلب ما تحتاجه مباشرة من أي متجر مفتوح في السوق.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="market-browser-cart-btn"
              onClick={() => setSubView('cart')}
              className="h-10 px-3.5 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <ShoppingCart className="w-4 h-4" aria-hidden="true" />
              <span>سلة المشتريات</span>
              {cartCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-white text-[#083B9C] font-mono-num text-[11px] font-extrabold">
                  {cartCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="market-browser-orders-btn"
              onClick={() => setSubView('orders')}
              className="h-10 px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1D63D8] border border-blue-200 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 dark:text-[#60A5FA] dark:border-blue-800/80 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Package className="w-4 h-4" aria-hidden="true" />
              <span>طلباتي ({placedOrders.length})</span>
            </button>

            <button
              type="button"
              onClick={onBackToManage}
              className="h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs cursor-pointer transition-colors"
            >
              {currentCourier ? 'العودة للطلبات' : 'إدارة متجري'}
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <label htmlFor="merchant-market-search" className="sr-only">
            ابحث عن متجر أو منتج في السوق
          </label>
          <Search
            className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="merchant-market-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن اسم متجر أو منتج أو حي داخل الشوملي..."
            className="w-full h-11 pr-10 pl-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح نص البحث"
              className="w-7 h-7 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center absolute left-2 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Category Filter Strip */}
        <div
          role="group"
          aria-label="تصفية المتاجر حسب القسم"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.id);
                  setSelectedClothingSubCategory('all');
                }}
                className={`h-9 px-3.5 rounded-xl border text-xs font-extrabold whitespace-nowrap cursor-pointer transition-all shrink-0 inline-flex items-center gap-1.5 ${getCategoryButtonColorClasses(
                  cat.id,
                  active,
                  cat.label
                )}`}
              >
                <CategoryIcon
                  categoryId={cat.id}
                  label={cat.label}
                  isSelected={active}
                  className="w-3.5 h-3.5 shrink-0"
                />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sticky Sub-navigation Bar for Clothing Category */}
      {selectedCategory === CLOTHING_CATEGORY_ID && (
        <nav
          aria-label="أقسام الملابس الفرعية"
          className="sticky top-14 sm:top-16 z-20 !mt-3 -mx-3 sm:mx-0 px-3 sm:px-4 py-2.5 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md rounded-none sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 border-b-slate-200/95 dark:border-b-slate-700/80 shadow-xs"
        >
          <div
            role="tablist"
            aria-label="تصفية الملابس حسب الفئة"
            className="flex items-center gap-2 overflow-x-auto"
          >
            {CLOTHING_SUB_CATEGORY_TABS.map((tab) => {
              const isActive = selectedClothingSubCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedClothingSubCategory(tab.id)}
                  className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-[box-shadow,transform,opacity] duration-150 ${
                    isActive
                      ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-blue-50 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Approved Stores Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Store className="w-5 h-5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
            <span>
              المتاجر المعتمدة في السوق ({sortedStores.length})
              {currentMerchant && otherStoresCount > 0 ? ` · ${otherStoresCount} متاجر أخرى` : ''}
            </span>
          </h3>
        </div>

        {sortedStores.length === 0 ? (
          <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
            <Store className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              لا توجد متاجر مطابقة لبحثك في هذا القسم حالياً.
            </p>
            {(searchQuery || selectedCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                  setSelectedClothingSubCategory('all');
                }}
                className="h-10 px-4 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] font-extrabold text-xs cursor-pointer"
              >
                عرض جميع المتاجر
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedStores.map((store) => {
              const isOwn = Boolean(currentMerchant && store.id === currentMerchant.id);
              const availability = isMerchantAcceptingOrders(store);
              const storeProductsCount = products.filter((p) => p.merchantId === store.id).length;

              return (
                <article
                  key={store.id}
                  className={`bg-white dark:bg-[#11192C] rounded-3xl border shadow-xs overflow-hidden flex flex-col justify-between transition-colors ${
                    isOwn
                      ? 'border-[#C99535]/70 dark:border-[#C99535]/50'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="relative h-36 bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <ResilientImage
                        src={store.image}
                        alt={store.storeName}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

                      <div className="absolute top-3 right-3 flex items-center gap-1.5 flex-wrap">
                        <span className="px-2.5 py-1 rounded-lg bg-[#1D63D8]/95 text-white text-[11px] font-extrabold">
                          {getCategoryLabel(store.category)}
                        </span>
                        {isOwn && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#C99535] text-white text-[11px] font-extrabold">
                            متجرك الحالي
                          </span>
                        )}
                      </div>

                      <span
                        className={`absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                          availability.open
                            ? 'bg-emerald-600/95 text-white'
                            : 'bg-red-600/95 text-white'
                        }`}
                      >
                        {availability.statusLabel}
                      </span>

                      <div className="absolute bottom-3 right-3 left-3 flex items-end justify-between gap-2 text-white">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <h4 className="font-extrabold text-sm sm:text-base truncate">
                              {store.storeName}
                            </h4>
                            <BadgeCheck className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
                          </div>
                          <p className="text-[11px] text-slate-200 truncate">
                            بإدارة: {store.ownerName}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/55 text-xs font-extrabold text-amber-300 shrink-0">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                          {store.rating.toFixed(1)}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                        <span className="truncate">{store.address}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                          <span>{availability.statusLabel}</span>
                        </span>
                        <span className="font-extrabold text-slate-800 dark:text-slate-200">
                          {storeProductsCount} {storeProductsCount === 1 ? 'منتج' : 'منتجات'}
                        </span>
                      </div>
                      {store.bio && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {store.bio}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-4 pb-4">
                    <button
                      type="button"
                      onClick={() => setActiveStoreId(store.id)}
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl font-extrabold text-xs sm:text-sm leading-snug text-center flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                        isOwn
                          ? 'bg-amber-50 hover:bg-amber-100 text-[#8A5E10] border border-amber-300 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 dark:text-[#F5D076] dark:border-amber-700/70'
                          : 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white'
                      }`}
                    >
                      {isOwn ? (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>
                        {isOwn
                          ? 'معاينة صفحتك'
                          : `تصفح والطلب من ${store.storeName}`}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Marketplace Products Overview (with Direct Ordering from Other Stores) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
            <span>منتجات المتاجر في السوق ({filteredProducts.length})</span>
          </h3>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center">
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
              لا توجد منتجات مطابقة للتصفية الحالية.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProducts.map((product) => {
              const store = merchantMap.get(product.merchantId);
              if (!store) return null;
              const isOwnProduct = Boolean(currentMerchant && store.id === currentMerchant.id);
              const availability = isMerchantAcceptingOrders(store);
              const ratingStats = computeProductRatingStats(product.id, productReviews);
              const imgCount = product.images && product.images.length > 0 ? product.images.length : 1;

              return (
                <article
                  key={product.id}
                  className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => setGalleryProduct(product)}
                      aria-label={`معاينة صور وتفاصيل ${product.name}`}
                      className="relative w-full aspect-[16/10] bg-slate-100 dark:bg-slate-800 overflow-hidden block cursor-pointer group"
                    >
                      <ResilientImage
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      {(imgCount > 1 || product.videoUrl) && (
                        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                          {imgCount > 1 && (
                            <span className="bg-black/70 text-white text-[11px] font-bold px-2 py-0.5 rounded-lg inline-flex items-center gap-1">
                              <Images className="w-3 h-3" aria-hidden="true" />
                              {imgCount}
                            </span>
                          )}
                          {product.videoUrl && (
                            <span className="bg-[#1D63D8]/95 text-white text-[11px] font-bold px-2 py-0.5 rounded-lg inline-flex items-center gap-1">
                              <Film className="w-3 h-3" aria-hidden="true" />
                              فيديو
                            </span>
                          )}
                        </div>
                      )}
                    </button>

                    <div className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-extrabold text-sm text-slate-900 dark:text-white line-clamp-1">
                          {product.name}
                        </h4>
                        {ratingStats.reviewCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-700 dark:text-[#F5D076] shrink-0">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-500" aria-hidden="true" />
                            {ratingStats.averageRating.toFixed(1)} ({ratingStats.reviewCount})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveStoreId(store.id)}
                          className="text-xs font-bold text-[#1D63D8] dark:text-[#60A5FA] hover:underline cursor-pointer truncate"
                        >
                          {store.storeName}
                          {isOwnProduct ? ' (متجرك)' : ''}
                        </button>
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white font-mono-num shrink-0">
                          {formatIQD(product.price)}
                        </span>
                      </div>

                      {product.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {product.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-4 pb-4 flex items-center gap-2">
                    {isOwnProduct ? (
                      <button
                        type="button"
                        onClick={() => setActiveStoreId(store.id)}
                        className="flex-1 h-10 rounded-xl bg-amber-50 hover:bg-amber-100 text-[#8A5E10] border border-amber-300 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 dark:text-[#F5D076] dark:border-amber-700/70 font-extrabold text-xs cursor-pointer transition-colors"
                      >
                        منتج من متجرك · معاينة
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={!availability.open}
                          onClick={() => handleOrderProduct(product, true)}
                          className={`flex-1 h-10 rounded-xl font-extrabold text-xs sm:text-sm ${
                            availability.open
                              ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white cursor-pointer'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {availability.open ? 'اطلب الآن' : 'المتجر مغلق'}
                        </button>
                        <button
                          type="button"
                          disabled={!availability.open}
                          onClick={() => handleOrderProduct(product, false)}
                          aria-label={`أضف ${product.name} إلى السلة`}
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                            availability.open
                              ? 'bg-blue-50 hover:bg-blue-100 text-[#1D63D8] border-blue-200 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 dark:text-[#60A5FA] dark:border-blue-800/80 cursor-pointer'
                              : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 cursor-not-allowed'
                          }`}
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {galleryProduct && (
        <ProductGalleryModal
          product={galleryProduct}
          merchant={galleryMerchant}
          merchantName={galleryMerchant?.storeName ?? 'متجر شوملي مول'}
          productReviews={productReviews}
          isStoreOpen={galleryStoreAvailability?.open ?? true}
          storeStatusLabel={galleryStoreAvailability?.statusLabel}
          closedReason={galleryStoreAvailability?.reason}
          browseOnly={Boolean(currentMerchant && galleryProduct.merchantId === currentMerchant.id)}
          onVisitStore={(merchantId) => {
            setGalleryProduct(null);
            setActiveStoreId(merchantId);
          }}
          onOrderNow={(p) => handleOrderProduct(p, true)}
          onAddToCart={(p) => handleOrderProduct(p, false)}
          onClose={() => setGalleryProduct(null)}
        />
      )}
    </section>
  );
}
