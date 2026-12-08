import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ShoppingCart,
  User,
  Plus,
  Minus,
  Trash2,
  LogIn,
  LogOut,
  CheckCircle2,
  Bike,
  Store,
  Banknote,
  Clock,
  Lock,
  Clapperboard,
  Loader2,
  MapPin,
  Pencil,
  ReceiptText,
  Package,
  Heart,
  ArrowRight,
  ChevronLeft,
  ShieldCheck,
  FileText,
} from 'lucide-react';
import { CategoryIcon, getCategoryButtonColorClasses } from './CategoryIcon';
import type {
  AdminSettings,
  AppState,
  CartItem,
  CategoryId,
  ClothingSubCategoryFilter,
  Courier,
  CustomerSavedAddress,
  CustomerTab,
  GeoCoordinates,
  Merchant,
  OrderTrackingStep,
  PaymentMethod,
  Product,
  UserRole,
} from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import {
  CLOTHING_CATEGORY_ID,
  CLOTHING_SUB_CATEGORY_TABS,
} from '../utils/clothingSubCategories';
import {
  canPlaceOrder,
  formatIQD,
  isMerchantAcceptingOrders,
} from '../utils/marketplace';
import {
  MAX_DELIVERY_RANGE_KM,
  evaluateOrderDeliveryQuote,
} from '../utils/deliveryPricing';
import { normalizeDigits } from '../utils/cards';
import { resolveAdminCredentials } from '../utils/adminAuth';
import {
  getPrescriptionApprovalStatus,
  isCustomQuoteOrder,
  isPharmacyMerchant,
} from '../utils/prescriptionOrder';
import { isShoppingListMerchant } from '../utils/groceryListOrder';
import type { ResolvedLocationResult } from '../utils/geolocation';
import type { ThemeMode } from '../utils/theme';
import { resolveStoreGpsTuple } from '../utils/tracking';
import { scrollViewportToTop } from '../utils/scrollTop';
import { ResilientImage } from './ResilientImage';
import { OrderTrackingView } from './OrderTrackingView';
import { ProductGalleryModal } from './ProductGalleryModal';
import { StoreProfileView } from './StoreProfileView';
import { ThemeToggleButton } from './ThemeToggleButton';
import { LocateMeButton } from './LocateMeButton';
import { ShomaliLocationPickerMap } from './ShomaliLocationPickerMap';
import { GuestAccountView } from './GuestAccountView';
import { AdminLoginModal } from './AdminLoginModal';
import { SupportWhatsAppCard } from './SupportWhatsAppCard';
import { PushNotificationPromptButton } from './PushNotificationPromptButton';
import { NotificationsBellTray } from './NotificationsBellTray';
import { TermsAndConditionsPage } from './TermsAndConditionsPage';
import { ShareFeedbackToast } from './ShareFeedbackToast';
import { SHARE_PREPARING_MESSAGE, type DeepLinkTarget } from '../utils/shareLinks';
import {
  resolveAccountIconTarget,
  shouldShowCustomerHeaderNotificationsBell,
  shouldShowSignInMenus,
} from '../utils/authVisibility';
import {
  PrescriptionOrderModal,
  type PrescriptionDraftPayload,
} from './PrescriptionOrderModal';
import {
  GroceryListOrderModal,
  type GroceryListDraftPayload,
} from './GroceryListOrderModal';
import { ReelsView } from './ReelsView';
import {
  InstagramProductCard,
  InstagramProductCardSkeleton,
} from './InstagramProductCard';
import {
  DEFAULT_FEED_BATCH_SIZE,
  buildInstagramMarketFeed,
  isProductLikedByUser,
  sliceFeedBatch,
} from '../utils/instagramFeed';
import {
  formatCleanCustomerAddress,
  getCustomerFavorites,
  getOrderRatingSummary,
  partitionCustomerOrders,
  resolveCustomerSavedAddresses,
} from '../utils/customerAccount';
import { CustomerProfileEditModal } from './CustomerProfileEditModal';
import { CustomerFavoritesAndSettings } from './CustomerFavoritesAndSettings';

interface CustomerViewProps {
  state: AppState;
  cart: CartItem[];
  activeOrderId: string | null;
  theme: ThemeMode;
  isCustomerAuthenticated: boolean;
  authenticatedMerchant: Merchant | null;
  authenticatedCourier: Courier | null;
  currentReelUserId: string;
  onToggleReelLike: (reelId: string, userId: string) => void;
  onToggleProductLike: (productId: string, userId: string) => void;
  onPublishReel: (payload: {
    id: string;
    merchantId: string;
    productId: string | null;
    videoUrl: string;
    posterUrl?: string;
    caption: string;
    durationSeconds: number;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onDeleteReel: (reelId: string, merchantId: string) => void;
  requestedTab?: {
    tab: CustomerTab;
    nonce: number;
    promptMessage?: string;
    showRoleOptions?: boolean;
  } | null;
  onOpenNotifications?: () => void;
  onToggleTheme: () => void;
  onAddToCart: (item: Omit<CartItem, 'quantity'>) => void;
  onUpdateCartQty: (id: string, delta: number) => void;
  onRemoveFromCart: (id: string) => void;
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
  onUpdateCustomerLocation: (address: string, coords?: GeoCoordinates) => void;
  onUpdateCustomerProfile: (payload: {
    name: string;
    phone: string;
    backupPhone?: string;
    bio?: string;
    address: string;
    savedAddresses: CustomerSavedAddress[];
    activeAddressId?: string;
  }) => void;
  onSelectTrackingOrder: (orderId: string | null) => void;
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
  onLogoutAuth: () => void;
  onSelectRoleOption: (role: Exclude<UserRole, 'start' | 'admin'>) => void;
  onRequireAuth: (reason: 'checkout' | 'add-product' | 'role-select') => void;
  pendingPrescriptionDraft: PrescriptionDraftPayload | null;
  onClearPendingPrescriptionDraft: () => void;
  onRequirePrescriptionAuth: (draft: PrescriptionDraftPayload) => void;
  onPlacePrescriptionOrder: (payload: {
    merchantId: string;
    prescriptionImage: string;
    prescriptionNotes: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    buyerMerchantId?: string;
    buyerCourierId?: string;
  }) => { ok: boolean; error?: string; orderId?: string };
  onApprovePrescriptionQuote: (orderId: string) => { ok: boolean; error?: string };
  onRejectPrescriptionQuote: (orderId: string) => { ok: boolean; error?: string };
  onCancelOrder: (orderId: string, reason?: string) => { ok: boolean; error?: string };
  pendingGroceryListDraft: GroceryListDraftPayload | null;
  onClearPendingGroceryListDraft: () => void;
  onRequireGroceryListAuth: (draft: GroceryListDraftPayload) => void;
  onPlaceGroceryListOrder: (payload: {
    merchantId: string;
    groceryListText: string;
    notes: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    buyerMerchantId?: string;
    buyerCourierId?: string;
  }) => { ok: boolean; error?: string; orderId?: string };
  isAdminAuthenticated?: boolean;
  adminIdentifier?: string | null;
  onOpenAdmin: (authenticatedIdentifier?: string) => void;
  onReturnToAdmin?: () => void;
  onLogoutAdmin?: () => void;
  onUpdateSettings?: (settings: AdminSettings) => void;
  activePushUserId?: string | null;
  notifications?: AppState['pushNotifications'];
  onMarkNotificationRead?: (notificationId: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onOpenPrivacyPolicy?: () => void;
  pendingDeepLink?: DeepLinkTarget | null;
  onConsumeDeepLink?: () => void;
  onActiveTabChange?: (tab: CustomerTab) => void;
}

export function CustomerView({
  state,
  cart,
  activeOrderId,
  theme,
  isCustomerAuthenticated,
  authenticatedMerchant,
  authenticatedCourier,
  activePushUserId,
  notifications = [],
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  currentReelUserId,
  onToggleReelLike,
  onToggleProductLike,
  onPublishReel,
  onDeleteReel,
  requestedTab,
  pendingPrescriptionDraft,
  onClearPendingPrescriptionDraft,
  onRequirePrescriptionAuth,
  onPlacePrescriptionOrder,
  onApprovePrescriptionQuote,
  onRejectPrescriptionQuote,
  pendingGroceryListDraft,
  onClearPendingGroceryListDraft,
  onRequireGroceryListAuth,
  onPlaceGroceryListOrder,
  onToggleTheme,
  onAddToCart,
  onUpdateCartQty,
  onRemoveFromCart,
  onPlaceOrder,
  onUpdateCustomerLocation,
  onUpdateCustomerProfile,
  onSelectTrackingOrder,
  onUpdateOrderStep,
  onCancelOrder,
  onRateOrder,
  onRateProduct,
  onLogoutAuth,
  onSelectRoleOption,
  onRequireAuth,
  isAdminAuthenticated = false,
  adminIdentifier,
  onOpenAdmin,
  onReturnToAdmin,
  onLogoutAdmin,
  onUpdateSettings,
  onOpenPrivacyPolicy,
  pendingDeepLink = null,
  onConsumeDeepLink,
  onActiveTabChange,
}: CustomerViewProps) {
  const [activeTab, setActiveTab] = useState<CustomerTab>('market');

  useEffect(() => {
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('all');
  const [selectedClothingSubCategory, setSelectedClothingSubCategory] =
    useState<ClothingSubCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [prescriptionMerchantId, setPrescriptionMerchantId] = useState<string | null>(null);
  const [groceryListMerchantId, setGroceryListMerchantId] = useState<string | null>(null);
  const [galleryProduct, setGalleryProduct] = useState<Product | null>(null);
  const [galleryInitialSlide, setGalleryInitialSlide] = useState<'video' | number>(0);
  const [checkoutName, setCheckoutName] = useState(state.customerName);
  const [checkoutPhone, setCheckoutPhone] = useState(state.customerPhone);
  const [checkoutAddress, setCheckoutAddress] = useState(state.customerAddress);
  const [checkoutCoords, setCheckoutCoords] = useState<GeoCoordinates | undefined>(
    state.customerCoords
  );
  const [checkoutError, setCheckoutError] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState('');
  const [authPromptMessage, setAuthPromptMessage] = useState('');
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [ordersTab, setOrdersTab] = useState<'current' | 'previous'>('current');
  const [accountSubView, setAccountSubView] = useState<'orders' | 'favorites' | 'terms' | null>(null);
  const [deepLinkReelId, setDeepLinkReelId] = useState<string | null>(null);
  const [shareToast, setShareToast] = useState<{
    message: string;
    isLoading?: boolean;
  } | null>(null);
  const shareToastTimerRef = useRef<number | null>(null);
  const isViewingTerms = activeTab === 'account' && accountSubView === 'terms';

  useEffect(() => {
    return () => {
      if (shareToastTimerRef.current !== null) {
        window.clearTimeout(shareToastTimerRef.current);
      }
    };
  }, []);

  const showShareToast = useCallback((msg: string) => {
    setShareToast({ message: msg, isLoading: false });
    if (shareToastTimerRef.current !== null) {
      window.clearTimeout(shareToastTimerRef.current);
    }
    shareToastTimerRef.current = window.setTimeout(() => {
      setShareToast(null);
    }, 2400);
  }, []);

  const clearShareToast = useCallback(() => {
    if (shareToastTimerRef.current !== null) {
      window.clearTimeout(shareToastTimerRef.current);
      shareToastTimerRef.current = null;
    }
    setShareToast(null);
  }, []);

  const handleSharePreparingChange = useCallback((isPreparing: boolean) => {
    if (isPreparing) {
      if (shareToastTimerRef.current !== null) {
        window.clearTimeout(shareToastTimerRef.current);
      }
      setShareToast({ message: SHARE_PREPARING_MESSAGE, isLoading: true });
    } else {
      setShareToast((prev) => (prev?.isLoading ? null : prev));
    }
  }, []);

  // Automatically open deep-linked product (?product=ID) or reel (?reel=ID) once catalog data is loaded
  useEffect(() => {
    if (!pendingDeepLink) return;

    if (pendingDeepLink.type === 'product') {
      const targetProduct = state.products.find((p) => p.id === pendingDeepLink.id);
      if (!targetProduct) return;
      onSelectTrackingOrder(null);
      setSelectedStoreId(null);
      setAccountSubView(null);
      setActiveTab('market');
      setGalleryInitialSlide(0);
      setGalleryProduct(targetProduct);
      onConsumeDeepLink?.();
      return;
    }

    if (pendingDeepLink.type === 'reel') {
      const targetReel = (state.productReels ?? []).find((r) => r.id === pendingDeepLink.id);
      if (!targetReel) return;
      const hasMerchant = state.merchants.some((m) => m.id === targetReel.merchantId);
      if (!hasMerchant) return;
      onSelectTrackingOrder(null);
      setSelectedStoreId(null);
      setAccountSubView(null);
      setDeepLinkReelId(targetReel.id);
      setActiveTab('reels');
      onConsumeDeepLink?.();
    }
  }, [
    pendingDeepLink,
    state.products,
    state.productReels,
    state.merchants,
    onSelectTrackingOrder,
    onConsumeDeepLink,
  ]);

  // Hidden 5-tap Admin Login Modal on "شوملي مول" logo
  const [logoClicks, setLogoClicks] = useState(0);
  const [showAdminLogin, setShowAdminLogin] = useState(false);

  const showSignInMenus = shouldShowSignInMenus({
    isCustomerAuthenticated,
    authenticatedMerchantId: authenticatedMerchant?.id,
    authenticatedCourierId: authenticatedCourier?.id,
  });
  const isAnyUserAuthenticated = !showSignInMenus;

  const accountIconTarget = resolveAccountIconTarget({
    isCustomerAuthenticated,
    authenticatedMerchantId: authenticatedMerchant?.id,
    authenticatedCourierId: authenticatedCourier?.id,
  });

  const handleNavigateTab = useCallback(
    (tab: CustomerTab) => {
      onSelectTrackingOrder(null);
      setSelectedStoreId(null);
      setAuthPromptMessage('');
      setFeedbackBanner('');
      setAccountSubView(null);
      setOrdersTab('current');
      clearShareToast();

      if (tab === 'account') {
        if (accountIconTarget === 'merchant_dashboard') {
          onSelectRoleOption('merchant');
          window.scrollTo({ top: 0, behavior: 'auto' });
          return;
        }
        if (accountIconTarget === 'courier_dashboard') {
          onSelectRoleOption('courier');
          window.scrollTo({ top: 0, behavior: 'auto' });
          return;
        }
      }

      setActiveTab(tab);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [accountIconTarget, clearShareToast, onSelectRoleOption, onSelectTrackingOrder]
  );

  // Guard against any programmatic route to 'account' stopping on an intermediate merchant/courier card
  useEffect(() => {
    if (activeTab !== 'account') return;
    if (accountIconTarget === 'merchant_dashboard') {
      onSelectRoleOption('merchant');
    } else if (accountIconTarget === 'courier_dashboard') {
      onSelectRoleOption('courier');
    }
  }, [activeTab, accountIconTarget, onSelectRoleOption]);

  useEffect(() => {
    if (!showSignInMenus) {
      setAuthPromptMessage('');
    }
  }, [showSignInMenus]);

  useEffect(() => {
    if (!isCustomerAuthenticated) {
      setAccountSubView(null);
      setOrdersTab('current');
    }
  }, [isCustomerAuthenticated]);

  useEffect(() => {
    if (activeTab !== 'account' || accountSubView !== 'orders') {
      setOrdersTab('current');
    }
  }, [activeTab, accountSubView]);

  useEffect(() => {
    if (pendingPrescriptionDraft && isAnyUserAuthenticated) {
      setPrescriptionMerchantId(pendingPrescriptionDraft.merchantId);
    }
  }, [pendingPrescriptionDraft, isAnyUserAuthenticated]);

  useEffect(() => {
    if (pendingGroceryListDraft && isAnyUserAuthenticated) {
      setGroceryListMerchantId(pendingGroceryListDraft.merchantId);
    }
  }, [pendingGroceryListDraft, isAnyUserAuthenticated]);

  useEffect(() => {
    if (isCustomerAuthenticated) {
      setCheckoutName(state.customerName);
      setCheckoutPhone(state.customerPhone);
      setCheckoutAddress(state.customerAddress);
      setCheckoutCoords(state.customerCoords);
    } else if (authenticatedMerchant) {
      setCheckoutName(authenticatedMerchant.ownerName);
      setCheckoutPhone(authenticatedMerchant.phone);
      setCheckoutAddress(authenticatedMerchant.address);
      setCheckoutCoords(authenticatedMerchant.coords);
    } else if (authenticatedCourier) {
      setCheckoutName(authenticatedCourier.name);
      setCheckoutPhone(authenticatedCourier.phone);
      setCheckoutAddress(
        authenticatedCourier.residenceAddress ||
          authenticatedCourier.zone ||
          ''
      );
      setCheckoutCoords(authenticatedCourier.currentCoords);
    } else {
      setCheckoutName('');
      setCheckoutPhone('');
      setCheckoutAddress('');
      setCheckoutCoords(undefined);
    }
  }, [
    isCustomerAuthenticated,
    authenticatedMerchant,
    authenticatedCourier,
    state.customerName,
    state.customerPhone,
    state.customerAddress,
    state.customerCoords,
  ]);

  useEffect(() => {
    if (!requestedTab) return;
    setSelectedStoreId(null);
    setFeedbackBanner('');
    setActiveTab(requestedTab.tab);
    if (showSignInMenus) {
      setAuthPromptMessage(requestedTab.promptMessage ?? '');
    } else {
      setAuthPromptMessage('');
    }
    return scrollViewportToTop({ blurActiveInput: true });
  }, [requestedTab, showSignInMenus]);

  const handleLogoTap = () => {
    const next = logoClicks + 1;
    if (next >= 5) {
      setLogoClicks(0);
      if (isAdminAuthenticated && onReturnToAdmin) {
        onReturnToAdmin();
      } else {
        setShowAdminLogin(true);
      }
    } else {
      setLogoClicks(next);
      if (activeTab !== 'market' || selectedStoreId || activeTrackingOrder) {
        onSelectTrackingOrder(null);
        setSelectedStoreId(null);
        setAuthPromptMessage('');
        setFeedbackBanner('');
        setActiveTab('market');
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }
  };

  // Instagram-style ranked & store-interleaved feed for "كل المنتجات"
  const instagramFeedEntries = useMemo(
    () =>
      buildInstagramMarketFeed({
        products: state.products,
        merchants: state.merchants,
        orders: state.orders,
        productLikes: state.productLikes,
        productReels: state.productReels,
        reelLikes: state.reelLikes,
        productReviews: state.productReviews,
        category: selectedCategory,
        subCategory:
          selectedCategory === CLOTHING_CATEGORY_ID ? selectedClothingSubCategory : 'all',
        query: searchQuery,
        includeClosedStores: true,
      }),
    [
      state.products,
      state.merchants,
      state.orders,
      state.productLikes,
      state.productReels,
      state.reelLikes,
      state.productReviews,
      selectedCategory,
      selectedClothingSubCategory,
      searchQuery,
    ]
  );

  // Progressive pagination & smooth infinite scroll (10 products per batch)
  const [visibleFeedCount, setVisibleFeedCount] = useState(DEFAULT_FEED_BATCH_SIZE);
  const [isLoadingMoreFeed, setIsLoadingMoreFeed] = useState(false);
  const feedSentinelRef = useRef<HTMLDivElement | null>(null);
  const loadMoreTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setVisibleFeedCount(DEFAULT_FEED_BATCH_SIZE);
    setIsLoadingMoreFeed(false);
    if (loadMoreTimerRef.current !== null) {
      window.clearTimeout(loadMoreTimerRef.current);
      loadMoreTimerRef.current = null;
    }
  }, [selectedCategory, selectedClothingSubCategory, searchQuery]);

  useEffect(() => {
    return () => {
      if (loadMoreTimerRef.current !== null) {
        window.clearTimeout(loadMoreTimerRef.current);
      }
    };
  }, []);

  const feedBatch = useMemo(
    () => sliceFeedBatch(instagramFeedEntries, visibleFeedCount, DEFAULT_FEED_BATCH_SIZE),
    [instagramFeedEntries, visibleFeedCount]
  );

  const loadNextFeedBatch = useCallback(() => {
    if (!feedBatch.hasMore || isLoadingMoreFeed) return;
    setIsLoadingMoreFeed(true);
    if (loadMoreTimerRef.current !== null) {
      window.clearTimeout(loadMoreTimerRef.current);
    }
    loadMoreTimerRef.current = window.setTimeout(() => {
      setVisibleFeedCount((prev) =>
        Math.min(instagramFeedEntries.length, prev + DEFAULT_FEED_BATCH_SIZE)
      );
      setIsLoadingMoreFeed(false);
      loadMoreTimerRef.current = null;
    }, 220);
  }, [feedBatch.hasMore, isLoadingMoreFeed, instagramFeedEntries.length]);

  useEffect(() => {
    if (activeTab !== 'market' || selectedStoreId || activeOrderId) return;
    if (!feedBatch.hasMore || isLoadingMoreFeed) return;
    const sentinel = feedSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadNextFeedBatch();
        }
      },
      { rootMargin: '220px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeTab, selectedStoreId, activeOrderId, feedBatch.hasMore, isLoadingMoreFeed, loadNextFeedBatch]);

  const merchantMap = useMemo(() => {
    const map = new Map(state.merchants.map((m) => [m.id, m]));
    return map;
  }, [state.merchants]);

  const [checkoutOsrmDistanceKm, setCheckoutOsrmDistanceKm] = useState<number | null>(null);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const cartTargetMerchant = cart.length > 0 ? merchantMap.get(cart[0].merchantId) ?? null : null;
  const cartTargetStoreTuple = useMemo(
    () =>
      cartTargetMerchant
        ? resolveStoreGpsTuple(cartTargetMerchant.coords, cartTargetMerchant.id)
        : null,
    [cartTargetMerchant]
  );
  const deliveryQuote = useMemo(
    () =>
      cart.length > 0
        ? evaluateOrderDeliveryQuote({
            merchant: cartTargetMerchant,
            customerCoords: checkoutCoords ?? state.customerCoords,
            customerAddress: checkoutAddress || state.customerAddress,
            settings: state.settings,
            roadDistanceKmOverride: checkoutOsrmDistanceKm,
          })
        : null,
    [
      cart.length,
      cartTargetMerchant,
      checkoutCoords,
      state.customerCoords,
      checkoutAddress,
      state.customerAddress,
      state.settings,
      checkoutOsrmDistanceKm,
    ]
  );
  const isDeliveryOutOfRange = Boolean(deliveryQuote && !deliveryQuote.ok);
  const totals = {
    subtotal: cartSubtotal,
    deliveryFee: deliveryQuote && deliveryQuote.ok ? deliveryQuote.deliveryFee : 0,
    total: cartSubtotal + (deliveryQuote && deliveryQuote.ok ? deliveryQuote.deliveryFee : 0),
  };

  const activeTrackingOrder = activeOrderId
    ? state.orders.find((o) => o.id === activeOrderId) ?? null
    : null;

  const selectedStore = selectedStoreId
    ? state.merchants.find((m) => m.id === selectedStoreId && m.status === 'approved') ?? null
    : null;

  const isViewingOwnStore = Boolean(
    authenticatedMerchant && selectedStore && authenticatedMerchant.id === selectedStore.id
  );

  const selectedStoreProducts = useMemo(
    () =>
      selectedStore && (isMerchantAcceptingOrders(selectedStore).open || isViewingOwnStore)
        ? state.products.filter((p) => p.merchantId === selectedStore.id)
        : [],
    [selectedStore, state.products, isViewingOwnStore]
  );

  const activeBuyerMerchantId = !isCustomerAuthenticated ? authenticatedMerchant?.id : undefined;
  const activeBuyerCourierId = !isCustomerAuthenticated ? authenticatedCourier?.id : undefined;

  const cartOrderCheck = canPlaceOrder(cart, state.merchants, undefined, activeBuyerMerchantId);

  const showToast = (msg: string) => {
    setFeedbackBanner(msg);
    window.setTimeout(() => {
      setFeedbackBanner((cur) => (cur === msg ? '' : cur));
    }, 3000);
  };

  const handleLocatedCustomer = (result: ResolvedLocationResult) => {
    const cleanAddress = result.isInsideShomali
      ? result.nearestNeighborhood
      : 'قضاء الشوملي · موقعي الحالي';
    setCheckoutAddress(cleanAddress);
    setCheckoutCoords(result.coords);
    onUpdateCustomerLocation(cleanAddress, result.coords);
    showToast(
      result.isInsideShomali
        ? `تم تحديد موقعك: ${result.nearestNeighborhood}`
        : `تم تحديث موقعك بنجاح (أقرب منطقة: ${result.nearestNeighborhood})`
    );
  };

  const handleOpenStorePage = (merchantId: string) => {
    clearShareToast();
    onSelectTrackingOrder(null);
    setSelectedStoreId(merchantId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOrderProduct = (product: Product, goToCart = false) => {
    const merchant = merchantMap.get(product.merchantId);
    const availability = isMerchantAcceptingOrders(merchant);
    if (!availability.open) {
      showToast(availability.reason ?? 'هذا المتجر مغلق حالياً ولا يستقبل طلبات');
      return;
    }

    if (cart.length > 0 && cart[0].merchantId !== product.merchantId) {
      setCheckoutError('ملاحظة: السلة تحتوي منتجات من متجر آخر، أكمل الطلب أو أفرغ السلة أولاً.');
      setSelectedStoreId(null);
      setActiveTab('cart');
      return;
    }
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
      if (!isAnyUserAuthenticated) {
        onRequireAuth('checkout');
        return;
      }
      setSelectedStoreId(null);
      setActiveTab('cart');
    } else {
      showToast(`تمت إضافة "${product.name}" إلى السلة`);
    }
  };

  const handleCheckoutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    if (!checkoutName.trim() || !checkoutPhone.trim() || !checkoutAddress.trim()) {
      setCheckoutError('يرجى إدخال الاسم ورقم الهاتف والعنوان في الشوملي');
      return;
    }
    const validation = canPlaceOrder(cart, state.merchants, undefined, activeBuyerMerchantId);
    if (!validation.ok) {
      setCheckoutError(validation.reason ?? 'تعذر إرسال الطلب');
      return;
    }
    if (deliveryQuote && !deliveryQuote.ok) {
      setCheckoutError(deliveryQuote.error ?? 'عذرًا، موقعك خارج نطاق التوصيل الحالي');
      return;
    }

    const result = onPlaceOrder({
      customerName: checkoutName.trim(),
      customerPhone: checkoutPhone.trim(),
      customerAddress: checkoutAddress.trim(),
      customerCoords: checkoutCoords,
      roadDistanceKmOverride: checkoutOsrmDistanceKm ?? undefined,
      buyerMerchantId: activeBuyerMerchantId,
      buyerCourierId: activeBuyerCourierId,
      paymentMethod: 'cash',
    });
    if (!result.ok) {
      setCheckoutError(result.error ?? 'تعذر إرسال الطلب');
    } else if (result.orderId) {
      onSelectTrackingOrder(result.orderId);
    }
  };

  if (state.settings.isAppPaused) {
    return (
      <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#0B1120] flex flex-col items-center justify-center p-6 text-center transition-colors duration-200">
        <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-8 shadow-sm space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center mx-auto">
            <Store className="w-8 h-8" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">التطبيق متوقف مؤقتاً</h1>
          <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
            أوقفت إدارة شوملي مول استقبال الطلبات مؤقتاً للصيانة والتحديث. سنعود للخدمة قريباً!
          </p>
          <button
            type="button"
            onClick={() => handleNavigateTab('account')}
            className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold cursor-pointer"
          >
            الدخول لحسابي
          </button>
        </div>
      </div>
    );
  }

  const isImmersiveReels =
    activeTab === 'reels' && !activeTrackingOrder && !selectedStore;
  const isAccountPage =
    activeTab === 'account' && !activeTrackingOrder && !selectedStore;
  const isCartPage =
    activeTab === 'cart' && !activeTrackingOrder && !selectedStore;

  const currentCustomerProfile = useMemo(
    () =>
      state.customers.find(
        (c) => normalizeDigits(c.phone) === normalizeDigits(state.customerPhone)
      ),
    [state.customers, state.customerPhone]
  );

  const cleanCustomerAddress = useMemo(
    () => formatCleanCustomerAddress(state.customerAddress),
    [state.customerAddress]
  );

  const customerSavedAddresses = useMemo(
    () => resolveCustomerSavedAddresses(currentCustomerProfile, cleanCustomerAddress),
    [currentCustomerProfile, cleanCustomerAddress]
  );

  const partitionedOrders = useMemo(
    () => partitionCustomerOrders(state.orders),
    [state.orders]
  );

  const customerFavorites = useMemo(
    () =>
      getCustomerFavorites({
        products: state.products,
        productLikes: state.productLikes,
        productReels: state.productReels,
        reelLikes: state.reelLikes,
        userId: currentReelUserId,
      }),
    [
      state.products,
      state.productLikes,
      state.productReels,
      state.reelLikes,
      currentReelUserId,
    ]
  );

  return (
    <div
      className={`min-h-screen bg-[#F0F2F5] dark:bg-[#0B1120] transition-colors duration-200 ${
        isImmersiveReels ? 'pb-0 md:pb-6' : 'pb-20 md:pb-8'
      }`}
    >
      {/* Royal Blue & White Sticky Market Header (hidden on mobile during full-screen 100dvh Reels) */}
      <header
        className={`${
          isImmersiveReels ? 'hidden md:block' : ''
        } sticky top-0 z-30 bg-white dark:bg-[#11192C] border-b border-slate-200 dark:border-slate-800 shadow-xs transition-colors`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Shomali Mall Brand Logo (5 taps opens Admin login) */}
          <button
            type="button"
            onClick={handleLogoTap}
            aria-label="شوملي مول"
            className="flex items-center gap-1.5 sm:gap-2 shrink-0 cursor-pointer rounded-xl px-1 py-1 focus-visible:outline-2 focus-visible:outline-[#1D63D8]"
          >
            <img
              src="/pwa-192x192.png"
              alt="أيقونة شوملي مول"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain shrink-0"
            />
            <div className="text-right min-w-0">
              <span className="block text-sm sm:text-base font-extrabold text-[#1D63D8] dark:text-[#60A5FA] leading-tight whitespace-nowrap">
                شوملي مول
              </span>
              <span className="hidden sm:block text-xs font-bold text-[#9A6F1E] dark:text-[#F5D076] leading-none">
                SHOMALI MALL
              </span>
            </div>
          </button>

          {/* Elevated Search Input ("دور على اي شي بالشوملي...") — hidden inside "حسابي" and "السلة" */}
          {!isAccountPage && !isCartPage && (
            <div className="flex-1 sm:max-w-lg min-w-0">
              <label htmlFor="customer-search-bar" className="sr-only">
                بحث في شوملي مول
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="customer-search-bar"
                  data-testid="market-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSelectedStoreId(null);
                    if (activeTrackingOrder) onSelectTrackingOrder(null);
                    if (activeTab !== 'market') {
                      setActiveTab('market');
                    }
                  }}
                  placeholder="دور على اي شي بالشوملي..."
                  className="w-full h-10 pr-9 pl-3 rounded-full bg-[#F0F2F5] dark:bg-slate-900 border border-transparent dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:bg-white dark:focus:bg-slate-800 focus:outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {shouldShowCustomerHeaderNotificationsBell({
              activeTab,
              isCustomerAuthenticated,
            }) && (
              <NotificationsBellTray
                audience="customer"
                activeUserId={activePushUserId}
                notifications={notifications}
                onMarkRead={(id) => onMarkNotificationRead?.(id)}
                onMarkAllRead={() => onMarkAllNotificationsRead?.()}
                onSelectOrder={(orderId) => onSelectTrackingOrder(orderId)}
              />
            )}

            {isAdminAuthenticated && onReturnToAdmin && (
              <button
                type="button"
                data-testid="header-return-admin-btn"
                onClick={onReturnToAdmin}
                className="inline-flex h-10 px-3 rounded-xl bg-[#121216] hover:bg-slate-800 border border-[#D4A243]/70 text-[#F5D076] font-extrabold text-xs items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs shrink-0"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>لوحة الإدارة</span>
              </button>
            )}

            {/* Desktop Guest Sign-in Shortcut Only */}
            {showSignInMenus && (
              <button
                type="button"
                data-testid="header-add-product-btn"
                onClick={() => onRequireAuth('role-select')}
                className="hidden sm:inline-flex h-10 px-3 rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 text-slate-950 font-extrabold text-xs items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs shrink-0"
              >
                <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>تسجيل الدخول أو إنشاء حساب</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Subtle Arabic RTL Notification Opt-in Banner (Market Home) */}
      {!isImmersiveReels && !activeTrackingOrder && !selectedStore && activeTab === 'market' && (
        <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-2.5">
          <PushNotificationPromptButton
            audience="customer"
            activeUserId={activePushUserId}
            variant="banner"
            dismissible
          />
        </div>
      )}

      {/* Feedback Notification Banner */}
      {feedbackBanner && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-3">
          <div
            role="status"
            className="bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white px-4 py-3 rounded-2xl shadow-sm flex items-center justify-between gap-3 text-sm font-bold"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#F5D076] shrink-0" aria-hidden="true" />
              <span>{feedbackBanner}</span>
            </div>
            {cartCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSelectTrackingOrder(null);
                  setSelectedStoreId(null);
                  setActiveTab('cart');
                }}
                className="bg-white text-[#1D63D8] px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap"
              >
                عرض السلة ({cartCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Facebook-like Responsive Shell (Desktop Sidebar + Center Feed) */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Desktop Navigation Sidebar */}
        <aside className="hidden md:block md:col-span-3 space-y-4">
          <div className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
            {[
              { id: 'market' as const, label: 'السوق', icon: Store },
              { id: 'reels' as const, label: 'ريلز', icon: Clapperboard },
              { id: 'cart' as const, label: `السلة (${cartCount})`, icon: ShoppingCart },
              { id: 'account' as const, label: 'حسابي', icon: User },
            ].map((nav) => {
              const Icon = nav.icon;
              const isActive = !activeTrackingOrder && !selectedStore && activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  data-testid={`sidebar-nav-${nav.id}`}
                  onClick={() => handleNavigateTab(nav.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold shomali-tab transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-[#1D63D8] dark:hover:text-[#60A5FA]'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{nav.label}</span>
                </button>
              );
            })}
          </div>

          {showSignInMenus && (
            <button
              type="button"
              data-testid="sidebar-signin-btn"
              onClick={() => onRequireAuth('role-select')}
              className="w-full h-11 px-3 rounded-2xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>تسجيل الدخول أو إنشاء حساب</span>
            </button>
          )}

          {/* Active Order Shortcut (only when customer logged in) */}
          {isCustomerAuthenticated &&
            state.orders.some(
              (o) => o.status !== 'delivered' && o.status !== 'cancelled'
            ) && (
              <div className="bg-blue-50 dark:bg-blue-950/40 rounded-2xl border border-blue-200 dark:border-blue-800/80 p-4 space-y-2">
                <p className="text-xs font-bold text-[#083B9C] dark:text-[#60A5FA]">لديك طلب قيد التوصيل</p>
                {state.orders
                  .filter((o) => o.status !== 'delivered' && o.status !== 'cancelled')
                  .slice(0, 1)
                  .map((ord) => (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => onSelectTrackingOrder(ord.id)}
                      className="w-full h-10 rounded-xl bg-[#1D63D8] hover:bg-[#083B9C] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Bike className="w-4 h-4" aria-hidden="true" />
                      <span>تتبع الطلب {ord.id}</span>
                    </button>
                  ))}
              </div>
            )}
        </aside>

        {/* Main Content Column */}
        <main className="md:col-span-9 space-y-6">
          {isCustomerAuthenticated &&
            !activeTrackingOrder &&
            state.orders
              .filter(
                (o) =>
                  isCustomQuoteOrder(o) &&
                  getPrescriptionApprovalStatus(o) === 'pending_customer' &&
                  !o.buyerMerchantId &&
                  !o.buyerCourierId
              )
              .slice(0, 2)
              .map((quoteOrder) => (
                <div
                  key={quoteOrder.id}
                  data-testid={`pending-prescription-banner-${quoteOrder.id}`}
                  className="rounded-3xl border-2 border-emerald-400 dark:border-emerald-600 bg-gradient-to-l from-emerald-50 via-white to-amber-50/60 dark:from-emerald-950/50 dark:via-[#11192C] dark:to-amber-950/30 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-[#8A5E10] dark:text-[#F5D076] shomali-badge font-extrabold">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>بانتظار موافقتك</span>
                      </span>
                      <span className="shomali-subtext font-mono-num font-bold text-slate-600 dark:text-slate-300">
                        {quoteOrder.id}
                      </span>
                    </div>
                    <h3 className="shomali-card-title font-extrabold text-slate-900 dark:text-white break-words">
                      {quoteOrder.orderType === 'market_list'
                        ? `تم تسعير قائمة مشترياتك من ${quoteOrder.merchantName}`
                        : quoteOrder.orderType === 'grocery_list'
                          ? `تم تسعير قائمة مسواكك من ${quoteOrder.merchantName}`
                          : `تم تسعير وصفتك الطبية من ${quoteOrder.merchantName}`}
                    </h3>
                    <p className="shomali-body font-bold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                      {quoteOrder.orderType === 'market_list'
                        ? 'سعر المشتريات'
                        : quoteOrder.orderType === 'grocery_list'
                          ? 'سعر المسواك'
                          : 'سعر الأدوية'}: {formatIQD(quoteOrder.subtotal)} · التوصيل: {formatIQD(quoteOrder.deliveryFee)} · الإجمالي: {formatIQD(quoteOrder.total)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`banner-approve-rx-${quoteOrder.id}`}
                      onClick={() => {
                        onApprovePrescriptionQuote(quoteOrder.id);
                        onSelectTrackingOrder(quoteOrder.id);
                      }}
                      className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold shomali-btn inline-flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>موافقة وإرسال للمندوب</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`banner-reject-rx-${quoteOrder.id}`}
                      onClick={() => onRejectPrescriptionQuote(quoteOrder.id)}
                      className="h-10 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 dark:bg-red-950/50 dark:border-red-800 dark:text-red-300 font-extrabold shomali-btn cursor-pointer whitespace-nowrap"
                    >
                      رفض وإلغاء
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTrackingOrder(quoteOrder.id)}
                      className="h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold shomali-btn cursor-pointer whitespace-nowrap"
                    >
                      التفاصيل
                    </button>
                  </div>
                </div>
              ))}

          {activeTrackingOrder ? (
            <OrderTrackingView
              order={activeTrackingOrder}
              courier={
                activeTrackingOrder.courierId
                  ? state.couriers.find((c) => c.id === activeTrackingOrder.courierId) ?? null
                  : null
              }
              merchantCoords={merchantMap.get(activeTrackingOrder.merchantId)?.coords}
              products={state.products}
              productReviews={state.productReviews}
              onBack={() => onSelectTrackingOrder(null)}
              onUpdateOrderStep={onUpdateOrderStep}
              onCancelOrder={onCancelOrder}
              onRateOrder={onRateOrder}
              onRateProduct={onRateProduct}
              onApprovePrescriptionQuote={onApprovePrescriptionQuote}
              onRejectPrescriptionQuote={onRejectPrescriptionQuote}
            />
          ) : selectedStore ? (
            <StoreProfileView
              merchant={selectedStore}
              products={selectedStoreProducts}
              productReviews={state.productReviews}
              state={state}
              currentUserId={currentReelUserId}
              authenticatedMerchant={authenticatedMerchant}
              isOwnStore={isViewingOwnStore}
              onBack={() => setSelectedStoreId(null)}
              onOrderProduct={handleOrderProduct}
              onOpenGallery={(product, initialSlide) => {
                setGalleryInitialSlide(initialSlide ?? 0);
                setGalleryProduct(product);
              }}
              onToggleReelLike={onToggleReelLike}
              onDeleteReel={onDeleteReel}
              onOpenPrescriptionOrder={() => setPrescriptionMerchantId(selectedStore.id)}
              onOpenGroceryListOrder={() => setGroceryListMerchantId(selectedStore.id)}
            />
          ) : (
            <>
              {activeTab === 'reels' && (
                <ReelsView
                  state={state}
                  currentUserId={currentReelUserId}
                  authenticatedMerchant={authenticatedMerchant}
                  immersiveFullScreen
                  initialReelId={deepLinkReelId}
                  onInitialReelHandled={() => setDeepLinkReelId(null)}
                  onToggleLike={onToggleReelLike}
                  onViewProduct={(prod) => {
                    setGalleryInitialSlide(0);
                    setGalleryProduct(prod);
                  }}
                  onOrderProductNow={(prod) => handleOrderProduct(prod, true)}
                  onOpenStore={(mid) => setSelectedStoreId(mid)}
                  onPublishReel={onPublishReel}
                  onDeleteReel={onDeleteReel}
                />
              )}

              {activeTab === 'market' && (
                <>
                  {/* Categories Horizontal Bar */}
                  <section aria-label="تصنيفات السوق" className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4">
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {CATEGORIES.map((cat) => {
                        const isSelected = selectedCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            data-testid={`category-tab-${cat.id}`}
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setSelectedClothingSubCategory('all');
                            }}
                            className={`px-3.5 sm:px-4 py-2 rounded-xl border shomali-tab font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer min-h-[40px] inline-flex items-center gap-1.5 ${getCategoryButtonColorClasses(
                              cat.id,
                              isSelected,
                              cat.label
                            )}`}
                          >
                            <CategoryIcon
                              categoryId={cat.id}
                              label={cat.label}
                              isSelected={isSelected}
                              className="w-4 h-4 shrink-0"
                            />
                            <span>{cat.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Sticky Sub-navigation Bar for Clothing Category */}
                  {selectedCategory === CLOTHING_CATEGORY_ID && (
                    <nav
                      aria-label="أقسام الملابس الفرعية"
                      data-testid="clothing-subnav-bar"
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
                              data-testid={`clothing-subtab-${tab.id}`}
                              onClick={() => setSelectedClothingSubCategory(tab.id)}
                              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-[box-shadow,transform,opacity] duration-150 ${
                                isActive
                                  ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white shadow-xs'
                                  : 'bg-[#F0F2F5] dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700 hover:text-[#1D63D8] dark:hover:text-[#60A5FA]'
                              }`}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    </nav>
                  )}

                  {/* Guest Quick Sign-In Strip */}
                  {showSignInMenus && (
                    <section
                      aria-label="إجراءات السوق السريعة"
                      className="flex items-center justify-end"
                    >
                      <button
                        type="button"
                        data-testid="market-add-product-btn"
                        onClick={() => onRequireAuth('role-select')}
                        className="w-full sm:w-auto h-10 px-3.5 rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 text-slate-950 font-extrabold shomali-btn inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
                      >
                        <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>تسجيل الدخول أو إنشاء حساب</span>
                      </button>
                    </section>
                  )}

                  {/* All Products Section — Instagram-Style Ranked & Progressive Feed */}
                  <section
                    aria-label="كل المنتجات"
                    data-testid="all-products-section"
                    className="space-y-3"
                  >

                    {instagramFeedEntries.length === 0 ? (
                      <div
                        data-testid="market-empty-state"
                        className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 px-6 py-12 text-center flex flex-col items-center justify-center gap-3"
                      >
                        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 flex items-center justify-center">
                          <Store className="w-7 h-7" aria-hidden="true" />
                        </div>
                        <div className="space-y-1 max-w-sm">
                          <h3 className="text-base font-extrabold text-slate-800 dark:text-white">
                            {searchQuery.trim() || selectedCategory !== 'all'
                              ? 'لا توجد منتجات مطابقة حالياً'
                              : 'لا توجد منتجات منشورة حالياً'}
                          </h3>
                          <p className="shomali-body text-slate-500 dark:text-slate-400">
                            {selectedCategory === CLOTHING_CATEGORY_ID &&
                            selectedClothingSubCategory !== 'all'
                              ? 'لا توجد منتجات ملابس مصنفة في هذا القسم الفرعي حالياً.'
                              : searchQuery.trim() || selectedCategory !== 'all'
                                ? 'جرّب تغيير كلمة البحث أو اختيار تصنيف آخر لعرض المتاجر المتاحة.'
                                : 'سيظهر هنا كل ما ينشره التجار المعتمدون في سوق قضاء الشوملي فور إضافته.'}
                          </p>
                        </div>
                        {selectedCategory === CLOTHING_CATEGORY_ID &&
                          selectedClothingSubCategory !== 'all' && (
                            <button
                              type="button"
                              data-testid="clothing-reset-subfilter-btn"
                              onClick={() => setSelectedClothingSubCategory('all')}
                              className="h-10 px-4 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-[#1D63D8] dark:text-[#60A5FA] font-extrabold text-xs sm:text-sm cursor-pointer transition-colors"
                            >
                              عرض جميع الملابس
                            </button>
                          )}
                      </div>
                    ) : (
                      <>
                        <div
                          data-testid="instagram-products-grid"
                          className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch"
                        >
                          {feedBatch.visibleItems.map((entry, idx) => (
                            <InstagramProductCard
                              key={entry.product.id}
                              product={entry.product}
                              merchant={entry.merchant}
                              isStoreOpen={entry.isStoreOpen}
                              likesCount={entry.likesCount}
                              ordersCount={entry.ordersCount}
                              isLiked={isProductLikedByUser(
                                state.productLikes,
                                entry.product.id,
                                currentReelUserId
                              )}
                              priority={idx < 4}
                              onToggleLike={(productId) =>
                                onToggleProductLike(productId, currentReelUserId)
                              }
                              onOpenStore={handleOpenStorePage}
                              onOpenGallery={(prod, initialSlide) => {
                                clearShareToast();
                                setGalleryInitialSlide(initialSlide ?? 0);
                                setGalleryProduct(prod);
                              }}
                              onOrderProduct={handleOrderProduct}
                              onShareFeedback={showShareToast}
                              onSharePreparingChange={handleSharePreparingChange}
                            />
                          ))}

                          {isLoadingMoreFeed && (
                            <>
                              <InstagramProductCardSkeleton />
                              <InstagramProductCardSkeleton />
                            </>
                          )}
                        </div>

                        {/* Progressive Infinite Scroll Sentinel + Lightweight Spinner / Fallback */}
                        {feedBatch.hasMore ? (
                          <div
                            ref={feedSentinelRef}
                            data-testid="market-feed-sentinel"
                            className="py-4 flex flex-col items-center justify-center gap-2.5"
                          >
                            {isLoadingMoreFeed ? (
                              <div
                                role="status"
                                data-testid="market-feed-loading"
                                className="inline-flex items-center gap-2 shomali-subtext font-bold text-[#1D63D8] dark:text-[#60A5FA]"
                              >
                                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                <span>جاري تحميل المزيد من المنتجات...</span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                data-testid="market-load-more-btn"
                                onClick={loadNextFeedBatch}
                                className="h-10 px-5 rounded-xl bg-white dark:bg-[#11192C] hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#1D63D8] dark:text-[#60A5FA] font-extrabold shomali-btn transition-colors cursor-pointer"
                              >
                                تحميل المزيد ({feedBatch.remainingCount} منتج متبقٍ)
                              </button>
                            )}
                          </div>
                        ) : (
                          instagramFeedEntries.length > DEFAULT_FEED_BATCH_SIZE && (
                            <p
                              data-testid="market-feed-end"
                              className="py-3 text-center shomali-subtext font-semibold text-slate-500 dark:text-slate-400"
                            >
                              تم عرض جميع المنتجات المتوفرة ({instagramFeedEntries.length} منتج)
                            </p>
                          )
                        )}
                      </>
                    )}
                  </section>
                </>
              )}

              {/* Cart & Checkout Tab */}
              {activeTab === 'cart' && (
                <section className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-6">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 gap-2">
                    <h2 className="shomali-section-title font-extrabold text-slate-900 dark:text-white">سلة الطلبات والدفع</h2>
                    <span className="shomali-subtext font-bold text-[#1D63D8] dark:text-[#60A5FA] shrink-0">
                      {cartCount} منتجات
                    </span>
                  </div>

                  {cart.length === 0 ? (
                    <div className="py-10 text-center space-y-4">
                      <ShoppingCart className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
                      <p className="shomali-body text-slate-600 dark:text-slate-300 font-bold">سلة التسوق فارغة حالياً</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('market')}
                        className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold shomali-btn cursor-pointer"
                      >
                        تصفح متاجر الشوملي
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      {/* Cart Items */}
                      <div className="lg:col-span-7 space-y-3" data-testid="cart-items-list">
                        {cart.map((item) => (
                          <div
                            key={item.id}
                            data-testid={`cart-item-card-${item.id}`}
                            className="flex items-start gap-3.5 p-3.5 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-900/70"
                          >
                            <ResilientImage
                              src={item.image}
                              alt={item.name}
                              className="w-20 h-20 rounded-xl object-cover border border-slate-200/80 dark:border-slate-700 shrink-0"
                            />

                            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                              {/* Top Row: Full Product Name + Clear Price */}
                              <div className="space-y-1 text-right">
                                <h3 className="font-bold text-sm text-slate-900 dark:text-white leading-snug break-words">
                                  {item.name}
                                </h3>
                                <p className="text-sm font-extrabold text-[#1D63D8] dark:text-[#60A5FA] tabular-nums">
                                  {formatIQD(item.price)}
                                </p>
                              </div>

                              {/* Bottom Row: Quantity Stepper + Delete Button */}
                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <div className="inline-flex items-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shadow-2xs">
                                  <button
                                    type="button"
                                    onClick={() => onUpdateCartQty(item.id, 1)}
                                    aria-label={`زيادة كمية ${item.name}`}
                                    className="w-8 h-8 rounded-lg hover:bg-blue-50 dark:hover:bg-slate-700 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center cursor-pointer transition-colors"
                                  >
                                    <Plus className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                  <span className="min-w-[2rem] text-center text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onUpdateCartQty(item.id, -1)}
                                    aria-label={`إنقاص كمية ${item.name}`}
                                    className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                                  >
                                    <Minus className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => onRemoveFromCart(item.id)}
                                  aria-label={`حذف ${item.name} من السلة`}
                                  className="h-9 px-2.5 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 inline-flex items-center justify-center gap-1 text-xs font-bold cursor-pointer transition-colors shrink-0"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  <span>حذف</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Checkout Column */}
                      <div className="lg:col-span-5 space-y-4">
                        {!isAnyUserAuthenticated ? (
                          <div className="space-y-4">
                            <div
                              data-testid="customer-checkout-summary"
                              className="rounded-2xl border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/40 p-4 space-y-2 text-sm"
                            >
                              <div className="flex justify-between">
                                <span className="text-slate-700 dark:text-slate-300">مجموع المنتجات</span>
                                <strong className="font-mono-num text-slate-900 dark:text-white">{formatIQD(totals.subtotal)}</strong>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-700 dark:text-slate-300">
                                  أجرة التوصيل
                                  {deliveryQuote ? (
                                    <span className="text-xs text-slate-500 dark:text-slate-400 mr-1 font-mono-num">
                                      ({deliveryQuote.distanceKm} كم)
                                    </span>
                                  ) : null}
                                </span>
                                <strong className="font-mono-num text-slate-900 dark:text-white">
                                  {isDeliveryOutOfRange ? 'خارج النطاق' : formatIQD(totals.deliveryFee)}
                                </strong>
                              </div>
                              <div className="flex justify-between text-base font-extrabold text-[#083B9C] dark:text-[#60A5FA] pt-2 border-t border-blue-200 dark:border-blue-800/80">
                                <span>المبلغ عند الاستلام</span>
                                <strong className="font-mono-num">{formatIQD(totals.total)}</strong>
                              </div>
                            </div>

                            {isDeliveryOutOfRange && deliveryQuote?.error && (
                              <div
                                role="alert"
                                data-testid="customer-delivery-out-of-range-alert"
                                className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs font-bold text-red-700 dark:text-red-300"
                              >
                                <MapPin className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{deliveryQuote.error}</span>
                              </div>
                            )}

                            {!cartOrderCheck.ok && (
                              <div
                                role="alert"
                                className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs font-bold text-red-700 dark:text-red-300"
                              >
                                <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{cartOrderCheck.reason}</span>
                              </div>
                            )}

                            <button
                              type="button"
                              data-testid="guest-checkout-cta"
                              disabled={!cartOrderCheck.ok || isDeliveryOutOfRange}
                              onClick={() => onRequireAuth('checkout')}
                              className={`w-full h-12 rounded-2xl font-extrabold text-sm shadow-sm ${
                                cartOrderCheck.ok && !isDeliveryOutOfRange
                                  ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white cursor-pointer'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                              }`}
                            >
                              {!cartOrderCheck.ok
                                ? 'المتجر مغلق حالياً — لا يمكن الطلب'
                                : isDeliveryOutOfRange
                                  ? 'موقعك خارج نطاق التوصيل الحالي'
                                  : `اتمام الطلب (${formatIQD(totals.total)})`}
                            </button>
                          </div>
                        ) : (
                          <form onSubmit={handleCheckoutSubmit} className="space-y-4">
                            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 bg-white dark:bg-slate-900/70">
                              <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                                معلومات التوصيل في الشوملي
                              </h3>

                              <div>
                                <label htmlFor="chk-name" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                                  الاسم الكامل
                                </label>
                                <input
                                  id="chk-name"
                                  type="text"
                                  value={checkoutName}
                                  onChange={(e) => setCheckoutName(e.target.value)}
                                  className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-white focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm"
                                />
                              </div>

                              <div>
                                <label htmlFor="chk-phone" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                                  رقم الهاتف
                                </label>
                                <input
                                  id="chk-phone"
                                  type="tel"
                                  value={checkoutPhone}
                                  onChange={(e) => setCheckoutPhone(e.target.value)}
                                  className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-white focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm font-mono-num"
                                />
                              </div>

                              <div className="space-y-2.5">
                                <label htmlFor="chk-address" className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                                  المنطقة / الحي
                                </label>
                                <input
                                  id="chk-address"
                                  data-testid="checkout-address-input"
                                  type="text"
                                  value={checkoutAddress}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    setCheckoutAddress(nextVal);
                                    setCheckoutCoords(undefined);
                                    setCheckoutOsrmDistanceKm(null);
                                    onUpdateCustomerLocation(nextVal, undefined);
                                  }}
                                  placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
                                  className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm bg-white dark:bg-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                />

                                <ShomaliLocationPickerMap
                                  value={checkoutCoords}
                                  onChange={(_coords, resolved) => handleLocatedCustomer(resolved)}
                                  originCoords={cartTargetStoreTuple}
                                  originLabel={cartTargetMerchant?.storeName ?? 'المتجر'}
                                  pinLabel="موقع التوصيل"
                                  gpsButtonLabel="تحديد موقعي (GPS)"
                                  helperText="اضغط «تحديد موقعي (GPS)» أو حدد منزلك على الخريطة لحساب المسافة وأجرة التوصيل مباشرةً."
                                  heightClass="h-52"
                                  testIdPrefix="checkout-location"
                                  onRouteCalculated={(route) =>
                                    setCheckoutOsrmDistanceKm(route ? route.distanceKm : null)
                                  }
                                />

                                {checkoutCoords && (
                                  <div
                                    data-testid="checkout-gps-badge"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold"
                                  >
                                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>تم تحديد موقعك على الخريطة ✓</span>
                                  </div>
                                )}
                              </div>

                              {/* Payment Method: Cash on Delivery Only */}
                              <div className="pt-2 space-y-2">
                                <span className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                                  طريقة الدفع
                                </span>
                                <div
                                  data-testid="checkout-payment-cash-only"
                                  className="h-12 px-3.5 rounded-xl border border-[#083B9C] bg-[#1D63D8] text-white text-xs font-extrabold flex items-center justify-between gap-2"
                                >
                                  <span className="flex items-center gap-2">
                                    <Banknote className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    <span>الدفع عند الاستلام</span>
                                  </span>
                                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" aria-hidden="true" />
                                </div>
                              </div>
                            </div>

                            {/* Totals Breakdown */}
                            <div
                              data-testid="customer-checkout-summary"
                              className="rounded-2xl border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/40 p-4 space-y-2 text-sm"
                            >
                              <div className="flex justify-between">
                                <span className="text-slate-700 dark:text-slate-300">مجموع المنتجات</span>
                                <strong className="font-mono-num text-slate-900 dark:text-white">{formatIQD(totals.subtotal)}</strong>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-700 dark:text-slate-300">
                                  أجرة التوصيل
                                  {deliveryQuote ? (
                                    <span className="text-xs text-slate-500 dark:text-slate-400 mr-1 font-mono-num">
                                      ({deliveryQuote.distanceKm} كم)
                                    </span>
                                  ) : null}
                                </span>
                                <strong className="font-mono-num text-slate-900 dark:text-white">
                                  {isDeliveryOutOfRange ? 'خارج النطاق' : formatIQD(totals.deliveryFee)}
                                </strong>
                              </div>
                              <div className="flex justify-between text-base font-extrabold text-[#083B9C] dark:text-[#60A5FA] pt-2 border-t border-blue-200 dark:border-blue-800/80">
                                <span>المبلغ عند الاستلام</span>
                                <strong className="font-mono-num">{formatIQD(totals.total)}</strong>
                              </div>
                            </div>

                            {isDeliveryOutOfRange && deliveryQuote?.error && (
                              <div
                                role="alert"
                                data-testid="customer-delivery-out-of-range-alert"
                                className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs font-bold text-red-700 dark:text-red-300"
                              >
                                <MapPin className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{deliveryQuote.error}</span>
                              </div>
                            )}

                            {!cartOrderCheck.ok && (
                              <div
                                role="alert"
                                className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs font-bold text-red-700 dark:text-red-300"
                              >
                                <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{cartOrderCheck.reason}</span>
                              </div>
                            )}

                            {checkoutError && (
                              <p role="alert" className="text-sm font-bold text-red-600 dark:text-red-400">
                                {checkoutError}
                              </p>
                            )}

                            <button
                              type="submit"
                              data-testid="checkout-submit-btn"
                              disabled={!cartOrderCheck.ok || isDeliveryOutOfRange}
                              className={`w-full h-11 rounded-2xl font-extrabold text-sm shadow-sm ${
                                cartOrderCheck.ok && !isDeliveryOutOfRange
                                  ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white cursor-pointer'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                              }`}
                            >
                              {!cartOrderCheck.ok
                                ? 'المتجر مغلق حالياً — لا يمكن الطلب'
                                : isDeliveryOutOfRange
                                  ? 'موقعك خارج نطاق التوصيل الحالي'
                                  : `تأكيد الطلب — الدفع عند الاستلام (${formatIQD(totals.total)})`}
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Account Tab: Compact Guest Entry & Settings screen for guests, active profile for signed-in users */}
              {activeTab === 'account' && (
                <section className="space-y-4">
                  {!showSignInMenus && (
                    <PushNotificationPromptButton
                      audience="customer"
                      activeUserId={activePushUserId}
                    />
                  )}
                  {isAdminAuthenticated && (
                    <div
                      data-testid="active-admin-session-card"
                      className="rounded-3xl bg-[#121216] border border-[#D4A243]/60 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-[#D4A243]/15 border border-[#D4A243]/40 text-[#F5D076] flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-white">
                            جلسة إدارة شوملي مول نشطة
                          </p>
                          {adminIdentifier && (
                            <p
                              className="text-xs text-[#F5D076] font-mono-num truncate mt-0.5"
                              dir="ltr"
                            >
                              {adminIdentifier}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {onReturnToAdmin && (
                          <button
                            type="button"
                            data-testid="return-to-admin-btn"
                            onClick={onReturnToAdmin}
                            className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                            <span>العودة إلى لوحة الإدارة</span>
                          </button>
                        )}
                        {onLogoutAdmin && (
                          <button
                            type="button"
                            data-testid="customer-admin-logout-btn"
                            onClick={onLogoutAdmin}
                            className="h-10 px-3.5 rounded-xl bg-red-950/60 hover:bg-red-900/70 border border-red-700/60 text-red-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <LogOut className="w-4 h-4 text-red-400" aria-hidden="true" />
                            <span>تسجيل الخروج</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {showSignInMenus && (
                    <GuestAccountView
                      theme={theme}
                      onToggleTheme={onToggleTheme}
                      onSelectRole={onSelectRoleOption}
                      promptMessage={authPromptMessage || undefined}
                      activeMerchantName={authenticatedMerchant?.storeName ?? null}
                      activeCourierName={authenticatedCourier?.name ?? null}
                      settings={state.settings}
                      onOpenPrivacyPolicy={onOpenPrivacyPolicy}
                      onOpenTerms={() => {
                        setAccountSubView('terms');
                        scrollViewportToTop();
                      }}
                    />
                  )}

                  {isCustomerAuthenticated && accountSubView === 'orders' ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          data-testid="account-subview-back-btn"
                          onClick={() => {
                            setOrdersTab('current');
                            setAccountSubView(null);
                            window.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#11192C] border border-slate-200 dark:border-slate-800 hover:border-[#1D63D8] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-extrabold cursor-pointer transition-colors shadow-xs"
                        >
                          <ArrowRight className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                          <span>رجوع إلى حسابي</span>
                        </button>
                      </div>

                      {/* Orders & Live Delivery Tracking Sub-Screen with Current / Previous Tabs */}
                      <div
                        data-testid="customer-orders-section"
                        className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <h3 className="shomali-section-title font-extrabold text-slate-900 dark:text-white">
                            طلباتي وتتبع التوصيل
                          </h3>

                          <div
                            role="tablist"
                            aria-label="تصنيف الطلبات"
                            className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1 gap-1"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={ordersTab === 'current'}
                              data-testid="orders-tab-current"
                              onClick={() => setOrdersTab('current')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                                ordersTab === 'current'
                                  ? 'bg-white dark:bg-[#11192C] text-[#1D63D8] dark:text-[#60A5FA] shadow-xs'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              طلبات حالية ({partitionedOrders.current.length})
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={ordersTab === 'previous'}
                              data-testid="orders-tab-previous"
                              onClick={() => setOrdersTab('previous')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                                ordersTab === 'previous'
                                  ? 'bg-white dark:bg-[#11192C] text-[#1D63D8] dark:text-[#60A5FA] shadow-xs'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              طلبات سابقة ({partitionedOrders.previous.length})
                            </button>
                          </div>
                        </div>

                        {(() => {
                          const visibleOrders =
                            ordersTab === 'current'
                              ? partitionedOrders.current
                              : partitionedOrders.previous;

                          if (visibleOrders.length === 0) {
                            return (
                              <div
                                data-testid="orders-empty-state"
                                className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-5 text-center space-y-2.5"
                              >
                                <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                                  {ordersTab === 'current'
                                    ? 'لا توجد طلبات حالية قيد التجهيز أو التوصيل الآن.'
                                    : 'لا توجد طلبات سابقة مكتملة أو ملغاة حتى الآن.'}
                                </p>
                                {ordersTab === 'current' && partitionedOrders.previous.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setOrdersTab('previous')}
                                    className="px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] text-xs font-extrabold cursor-pointer"
                                  >
                                    عرض الطلبات السابقة ({partitionedOrders.previous.length})
                                  </button>
                                )}
                              </div>
                            );
                          }

                          return (
                            <div className="space-y-3">
                              {visibleOrders.map((order) => {
                                const rxApproval = getPrescriptionApprovalStatus(order);
                                const isCustomQuote = isCustomQuoteOrder(order);
                                const isGroceryList = order.orderType === 'grocery_list';
                                const isMarketList = order.orderType === 'market_list';
                                const isWrittenList = isGroceryList || isMarketList;
                                const isAwaitingQuoteApproval =
                                  isCustomQuote && rxApproval === 'pending_customer';
                                const isAwaitingPharmacyPrice =
                                  isCustomQuote && rxApproval === 'pending_pricing';
                                const ratingSummary = getOrderRatingSummary(order);

                                const statusLabel = isAwaitingPharmacyPrice
                                  ? isWrittenList
                                    ? 'بانتظار تسعير المتجر'
                                    : 'بانتظار تسعير الصيدلية'
                                  : isAwaitingQuoteApproval
                                    ? 'مسعرة — بانتظار موافقتك'
                                    : rxApproval === 'rejected'
                                      ? 'مرفوضة — تم الإلغاء'
                                      : order.status === 'pending_courier'
                                        ? 'بانتظار المندوب'
                                        : order.status === 'at_store'
                                          ? 'في المحل'
                                          : order.status === 'on_the_way'
                                            ? 'في الطريق'
                                            : order.status === 'delivered'
                                              ? 'تم التوصيل'
                                              : 'تم إلغاء الطلب';

                                const statusBadgeTone =
                                  order.status === 'delivered'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                                    : order.status === 'cancelled' || rxApproval === 'rejected'
                                      ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800'
                                      : isAwaitingPharmacyPrice || isAwaitingQuoteApproval
                                        ? 'bg-amber-50 text-[#8A5E10] border-amber-200 dark:bg-amber-950/50 dark:text-[#F5D076] dark:border-amber-800'
                                        : 'bg-blue-50 text-[#1D63D8] border-blue-200 dark:bg-blue-950/50 dark:text-[#60A5FA] dark:border-blue-800';

                                return (
                                  <article
                                    key={order.id}
                                    data-testid={`customer-order-card-${order.id}`}
                                    className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-4 flex flex-col gap-3"
                                  >
                                    {/* Top Row: Order Meta + Single Clear Status Badge */}
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5 shomali-subtext text-slate-500 dark:text-slate-400 min-w-0">
                                        <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                                          {order.id}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-bold text-slate-700 dark:text-slate-200">
                                          {order.merchantName}
                                        </span>
                                        {order.orderType === 'prescription' && (
                                          <span className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-extrabold shomali-badge">
                                            وصفة طبية
                                          </span>
                                        )}
                                        {isGroceryList && (
                                          <span className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-extrabold shomali-badge">
                                            قائمة مسواك
                                          </span>
                                        )}
                                        {isMarketList && (
                                          <span className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-extrabold shomali-badge">
                                            قائمة مشتريات
                                          </span>
                                        )}
                                      </div>

                                      <span
                                        data-testid={`order-status-pill-${order.id}`}
                                        className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-extrabold whitespace-nowrap ${statusBadgeTone}`}
                                      >
                                        {statusLabel}
                                      </span>
                                    </div>

                                    {/* Full-width Product Summary & Price (no cramped columns) */}
                                    <div className="w-full space-y-1">
                                      <p className="text-sm font-bold text-slate-800 dark:text-slate-100 leading-relaxed break-words">
                                        {order.items.map((i) => i.name).join('، ')}
                                      </p>
                                      {!isAwaitingPharmacyPrice && (
                                        <p className="text-sm font-black text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                                          {formatIQD(order.total)}
                                        </p>
                                      )}
                                      {order.status === 'cancelled' && order.cancellationReason && (
                                        <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                                          سبب الإلغاء: {order.cancellationReason}
                                        </p>
                                      )}
                                    </div>

                                    {/* Bottom Action Row */}
                                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                                      {order.status === 'delivered' && ratingSummary.isRated ? (
                                        <>
                                          <span
                                            data-testid={`order-rated-badge-${order.id}`}
                                            className="inline-flex items-center px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-[#F5D076] text-xs font-extrabold whitespace-nowrap"
                                          >
                                            {ratingSummary.displayLabel}
                                          </span>
                                          <button
                                            type="button"
                                            data-testid={`order-view-invoice-${order.id}`}
                                            onClick={() => onSelectTrackingOrder(order.id)}
                                            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 hover:text-[#1D63D8] dark:hover:text-[#60A5FA] border border-slate-200 dark:border-slate-700 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                          >
                                            <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
                                            <span>عرض الفاتورة</span>
                                          </button>
                                        </>
                                      ) : (
                                        <div className="w-full flex flex-wrap items-center gap-2">
                                          {isAwaitingQuoteApproval && (
                                            <>
                                              <button
                                                type="button"
                                                data-testid={`account-approve-rx-${order.id}`}
                                                onClick={() => {
                                                  onApprovePrescriptionQuote(order.id);
                                                  onSelectTrackingOrder(order.id);
                                                }}
                                                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer"
                                              >
                                                موافقة
                                              </button>
                                              <button
                                                type="button"
                                                data-testid={`account-reject-rx-${order.id}`}
                                                onClick={() => onRejectPrescriptionQuote(order.id)}
                                                className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 dark:bg-red-950/50 dark:border-red-800 dark:text-red-300 font-extrabold text-xs cursor-pointer"
                                              >
                                                رفض وإلغاء
                                              </button>
                                            </>
                                          )}
                                          <button
                                            type="button"
                                            data-testid={`order-primary-action-${order.id}`}
                                            onClick={() => onSelectTrackingOrder(order.id)}
                                            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs sm:text-sm cursor-pointer text-center"
                                          >
                                            {order.status === 'delivered'
                                              ? 'تقييم الطلب والمنتجات'
                                              : order.status === 'cancelled'
                                                ? 'عرض التفاصيل'
                                                : isAwaitingQuoteApproval
                                                  ? 'مراجعة السعر'
                                                  : 'تتبع الطلب'}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </article>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  ) : isCustomerAuthenticated && accountSubView === 'favorites' ? (
                    <CustomerFavoritesAndSettings
                      favoriteProducts={customerFavorites.favoriteProducts}
                      favoriteReels={customerFavorites.favoriteReels}
                      merchantMap={merchantMap}
                      onOpenProduct={(prod) => {
                        setGalleryInitialSlide(0);
                        setGalleryProduct(prod);
                      }}
                      onToggleProductLike={(productId) =>
                        onToggleProductLike(productId, currentReelUserId)
                      }
                      onOpenReels={() => handleNavigateTab('reels')}
                      onBrowseMarket={() => handleNavigateTab('market')}
                      onBack={() => {
                        setAccountSubView(null);
                        window.scrollTo({ top: 0, behavior: 'auto' });
                      }}
                    />
                  ) : (
                    <>
                      {isCustomerAuthenticated && (
                        <>
                          {/* Top Customer Profile Card */}
                          <div
                            data-testid="customer-account-card"
                            className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
                                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#3A84E3] to-[#033DA0] text-white flex items-center justify-center font-extrabold text-lg shrink-0">
                                  {state.customerName.charAt(0)}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="shomali-section-title font-extrabold text-slate-900 dark:text-white truncate">
                                      {state.customerName}
                                    </h2>
                                    <button
                                      type="button"
                                      data-testid="customer-edit-profile-btn"
                                      onClick={() => setShowEditProfileModal(true)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-950 text-[#1D63D8] dark:text-[#60A5FA] border border-blue-200/80 dark:border-blue-800/80 text-[11px] font-extrabold cursor-pointer transition-colors whitespace-nowrap"
                                    >
                                      <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>تعديل البيانات</span>
                                    </button>
                                  </div>
                                  <p
                                    data-testid="customer-clean-address"
                                    className="shomali-subtext text-slate-600 dark:text-slate-300 mt-1 flex items-center gap-1.5"
                                  >
                                    <MapPin className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                                    <span className="break-words">{cleanCustomerAddress}</span>
                                  </p>

                                  {/* Quick saved addresses switcher (e.g. المنزل / العمل) when multiple saved */}
                                  {customerSavedAddresses.length > 1 && (
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                      {customerSavedAddresses.map((saved) => {
                                        const isActiveAddr =
                                          formatCleanCustomerAddress(saved.address) === cleanCustomerAddress;
                                        return (
                                          <button
                                            key={saved.id}
                                            type="button"
                                            data-testid={`quick-address-chip-${saved.id}`}
                                            onClick={() => {
                                              const clean = formatCleanCustomerAddress(saved.address);
                                              setCheckoutAddress(clean);
                                              onUpdateCustomerLocation(clean, saved.coords);
                                              showToast(`تم تفعيل عنوان: ${saved.label}`);
                                            }}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                              isActiveAddr
                                                ? 'bg-[#1D63D8] text-white'
                                                : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                                            }`}
                                          >
                                            {saved.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* Customer Bio (replaces phone number & access code on main card for privacy) */}
                                  <p
                                    data-testid="customer-account-bio"
                                    className={`mt-2 text-xs sm:text-sm leading-relaxed break-words ${
                                      currentCustomerProfile?.bio
                                        ? 'text-slate-600 dark:text-slate-300 font-medium'
                                        : 'text-slate-400 dark:text-slate-500 font-normal'
                                    }`}
                                  >
                                    {currentCustomerProfile?.bio || 'لا توجد نبذة تعريفية بعد'}
                                  </p>
                                </div>
                              </div>

                              <div data-testid="customer-account-theme-toggle" className="shrink-0">
                                <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <LocateMeButton
                                variant="compact"
                                label="تحديد موقعي (GPS)"
                                onLocated={handleLocatedCustomer}
                              />
                            </div>
                          </div>

                          {/* Compact 2-Column Action Cards: "طلباتي" & "المفضلة" */}
                          <div
                            data-testid="customer-account-shortcuts-grid"
                            className="grid grid-cols-2 gap-3"
                          >
                            <button
                              type="button"
                              data-testid="account-open-orders-btn"
                              onClick={() => {
                                setOrdersTab('current');
                                setAccountSubView('orders');
                                window.scrollTo({ top: 0, behavior: 'auto' });
                              }}
                              className="group relative bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 hover:border-[#1D63D8] dark:hover:border-[#60A5FA] p-4 sm:p-5 text-right flex flex-col gap-3 cursor-pointer transition-all shadow-xs hover:shadow-sm"
                            >
                              <div className="flex items-start justify-between gap-2 w-full">
                                <div className="relative w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/80 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                                  <Package className="w-6 h-6" aria-hidden="true" />
                                  {partitionedOrders.current.length > 0 && (
                                    <span
                                      data-testid="account-orders-badge"
                                      className="absolute -top-1.5 -left-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#1D63D8] text-white text-[11px] font-black font-mono-num flex items-center justify-center shadow-xs border-2 border-white dark:border-[#11192C]"
                                    >
                                      {partitionedOrders.current.length}
                                    </span>
                                  )}
                                </div>
                                <ChevronLeft
                                  className="w-4 h-4 text-slate-400 group-hover:text-[#1D63D8] dark:group-hover:text-[#60A5FA] transition-colors mt-1 shrink-0"
                                  aria-hidden="true"
                                />
                              </div>
                              <div className="min-w-0">
                                <span className="block text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                                  طلباتي
                                </span>
                                <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                  {partitionedOrders.current.length === 1
                                    ? 'طلب حالي واحد'
                                    : partitionedOrders.current.length > 1
                                      ? `${partitionedOrders.current.length} طلبات حالية`
                                      : partitionedOrders.previous.length > 0
                                        ? `${partitionedOrders.previous.length} طلبات سابقة`
                                        : 'تتبع طلباتك'}
                                </span>
                              </div>
                            </button>

                            <button
                              type="button"
                              data-testid="account-open-favorites-btn"
                              onClick={() => {
                                setAccountSubView('favorites');
                                window.scrollTo({ top: 0, behavior: 'auto' });
                              }}
                              className="group relative bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 hover:border-rose-400 dark:hover:border-rose-500 p-4 sm:p-5 text-right flex flex-col gap-3 cursor-pointer transition-all shadow-xs hover:shadow-sm"
                            >
                              <div className="flex items-start justify-between gap-2 w-full">
                                <div className="relative w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/80 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                                  <Heart className="w-6 h-6" aria-hidden="true" />
                                  {customerFavorites.totalCount > 0 && (
                                    <span
                                      data-testid="account-favorites-badge"
                                      className="absolute -top-1.5 -left-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-black font-mono-num flex items-center justify-center shadow-xs border-2 border-white dark:border-[#11192C]"
                                    >
                                      {customerFavorites.totalCount}
                                    </span>
                                  )}
                                </div>
                                <ChevronLeft
                                  className="w-4 h-4 text-slate-400 group-hover:text-rose-500 transition-colors mt-1 shrink-0"
                                  aria-hidden="true"
                                />
                              </div>
                              <div className="min-w-0">
                                <span className="block text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                                  المفضلة
                                </span>
                                <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                  {customerFavorites.totalCount > 0
                                    ? `${customerFavorites.totalCount} محفوظ`
                                    : 'المنتجات والريلز'}
                                </span>
                              </div>
                            </button>
                          </div>
                        </>
                      )}

                      {!showSignInMenus && (
                        <>
                          {onOpenPrivacyPolicy && (
                            <button
                              type="button"
                              data-testid="account-privacy-policy-btn"
                              onClick={onOpenPrivacyPolicy}
                              className="group w-full bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 hover:border-[#1D63D8] dark:hover:border-[#60A5FA] p-4 sm:p-5 text-right flex items-center justify-between gap-3.5 cursor-pointer transition-all shadow-xs hover:shadow-sm"
                            >
                              <div className="flex items-center gap-3.5 min-w-0">
                                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#2B7AE4] to-[#083B9C] text-white flex items-center justify-center shrink-0 shadow-xs">
                                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                                </div>
                                <div className="min-w-0">
                                  <span className="block text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                                    سياسة الخصوصية
                                  </span>
                                  <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                    حماية بياناتك وحقوقك في شوملي مول
                                  </span>
                                </div>
                              </div>
                              <ChevronLeft
                                className="w-5 h-5 text-slate-400 group-hover:text-[#1D63D8] dark:group-hover:text-[#60A5FA] transition-colors shrink-0"
                                aria-hidden="true"
                              />
                            </button>
                          )}

                          <button
                            type="button"
                            data-testid="account-terms-btn"
                            onClick={() => {
                              setAccountSubView('terms');
                              scrollViewportToTop();
                            }}
                            className="group w-full bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 hover:border-[#1D63D8] dark:hover:border-[#60A5FA] p-4 sm:p-5 text-right flex items-center justify-between gap-3.5 cursor-pointer transition-all shadow-xs hover:shadow-sm"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#2B7AE4] to-[#083B9C] text-white flex items-center justify-center shrink-0 shadow-xs">
                                <FileText className="w-5 h-5" aria-hidden="true" />
                              </div>
                              <div className="min-w-0">
                                <span className="block text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                                  الشروط والأحكام
                                </span>
                                <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                  قواعد الاستخدام والطلبات في شوملي مول
                                </span>
                              </div>
                            </div>
                            <ChevronLeft
                              className="w-5 h-5 text-slate-400 group-hover:text-[#1D63D8] dark:group-hover:text-[#60A5FA] transition-colors shrink-0"
                              aria-hidden="true"
                            />
                          </button>

                          <SupportWhatsAppCard audience="customer" settings={state.settings} />

                          {isCustomerAuthenticated && (
                            <div className="pt-1 pb-2">
                              <button
                                type="button"
                                data-testid="customer-account-logout-btn"
                                onClick={() => {
                                  setAccountSubView(null);
                                  onLogoutAuth();
                                }}
                                aria-label="تسجيل الخروج"
                                className="w-full min-h-[48px] h-12 rounded-2xl bg-red-50 hover:bg-red-100 active:scale-[0.99] border border-red-200/90 text-red-700 dark:bg-red-950/45 dark:hover:bg-red-950/70 dark:border-red-800/75 dark:text-red-300 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all shadow-2xs"
                              >
                                <LogOut className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                                <span>تسجيل الخروج</span>
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {/* Terms & Conditions Full View (keeps mobile bottom navigation bar fixed at the bottom) */}
      {isViewingTerms && (
        <div
          data-testid="account-terms-overlay"
          className="fixed inset-x-0 top-0 bottom-[62px] md:bottom-0 z-30 overflow-y-auto overscroll-contain bg-[#0B1120] animate-modal-sheet-in"
          role="region"
          aria-label="الشروط والأحكام"
        >
          <TermsAndConditionsPage
            onBack={() => {
              setAccountSubView(null);
              scrollViewportToTop();
            }}
          />
        </div>
      )}

      {/* Fixed Mobile Bottom Navigation Bar (4 icons RTL: السوق | ريلز | السلة | حسابي) */}
      <nav
        aria-label="التنقل السفلي"
        data-testid="mobile-bottom-nav"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md border-t h-[62px] grid grid-cols-4 items-center transition-colors ${
          isImmersiveReels
            ? 'bg-black/85 border-white/12'
            : isViewingTerms
              ? 'bg-[#0B1120]/95 border-slate-800'
              : 'bg-white/95 dark:bg-[#11192C]/95 border-slate-200 dark:border-slate-800'
        }`}
      >
        {[
          { id: 'market' as const, label: 'السوق', icon: Store },
          { id: 'reels' as const, label: 'ريلز', icon: Clapperboard },
          { id: 'cart' as const, label: 'السلة', icon: ShoppingCart, badge: cartCount },
          { id: 'account' as const, label: 'حسابي', icon: User },
        ].map((item) => {
          const Icon = item.icon;
          const active = !activeTrackingOrder && !selectedStore && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`bottom-nav-${item.id}`}
              onClick={() => handleNavigateTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-1 px-1 relative cursor-pointer ${
                isImmersiveReels
                  ? active
                    ? 'text-white font-extrabold'
                    : 'text-white/60 font-semibold'
                  : isViewingTerms
                    ? active
                      ? 'text-[#60A5FA] font-extrabold'
                      : 'text-slate-400 font-semibold'
                    : active
                      ? 'text-[#1D63D8] dark:text-[#60A5FA] font-extrabold'
                      : 'text-slate-500 dark:text-slate-400 font-semibold'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" aria-hidden="true" />
                {item.badge ? (
                  <span className="absolute -top-1.5 -left-2.5 bg-[#1D63D8] text-white text-[11px] leading-none font-mono-num font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center">
                    {item.badge}
                  </span>
                ) : null}
              </div>
              <span className="shomali-nav-label whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Multi-Image + Video Product Gallery Modal */}
      {galleryProduct && (() => {
        const galleryMerchant = merchantMap.get(galleryProduct.merchantId);
        const galleryAvailability = isMerchantAcceptingOrders(galleryMerchant);
        return (
          <ProductGalleryModal
            product={galleryProduct}
            merchant={galleryMerchant}
            merchantName={galleryMerchant?.storeName ?? 'متجر الشوملي'}
            productReviews={state.productReviews}
            initialSlide={galleryInitialSlide}
            isStoreOpen={galleryAvailability.open}
            storeStatusLabel={galleryAvailability.statusLabel}
            closedReason={galleryAvailability.reason}
            onClose={() => setGalleryProduct(null)}
            onVisitStore={(merchantId) => {
              setGalleryProduct(null);
              handleOpenStorePage(merchantId);
            }}
            onOrderNow={(prod) => handleOrderProduct(prod, true)}
            onAddToCart={(prod) => handleOrderProduct(prod, false)}
          />
        );
      })()}

      {/* Pharmacy Prescription Order Modal */}
      {prescriptionMerchantId && (() => {
        const targetPharmacy = merchantMap.get(prescriptionMerchantId);
        if (!targetPharmacy || !isPharmacyMerchant(targetPharmacy)) return null;
        return (
          <PrescriptionOrderModal
            merchant={targetPharmacy}
            deliveryFee={state.settings.deliveryFee}
            isAuthenticated={isAnyUserAuthenticated}
            defaultName={checkoutName}
            defaultPhone={checkoutPhone}
            defaultAddress={checkoutAddress}
            defaultCoords={checkoutCoords}
            initialDraft={pendingPrescriptionDraft}
            onClose={() => {
              setPrescriptionMerchantId(null);
              onClearPendingPrescriptionDraft();
            }}
            onRequireAuth={(draft) => {
              setPrescriptionMerchantId(null);
              onRequirePrescriptionAuth(draft);
            }}
            onSubmitPrescription={(payload) => {
              const res = onPlacePrescriptionOrder({
                ...payload,
                buyerMerchantId: activeBuyerMerchantId,
                buyerCourierId: activeBuyerCourierId,
              });
              if (res.ok && res.orderId) {
                setPrescriptionMerchantId(null);
                onSelectTrackingOrder(res.orderId);
              }
              return res;
            }}
          />
        );
      })()}

      {/* Produce & Supermarket Written List Order Modal */}
      {groceryListMerchantId && (() => {
        const targetListStore = merchantMap.get(groceryListMerchantId);
        if (!targetListStore || !isShoppingListMerchant(targetListStore)) return null;
        return (
          <GroceryListOrderModal
            merchant={targetListStore}
            deliveryFee={state.settings.deliveryFee}
            isAuthenticated={isAnyUserAuthenticated}
            defaultName={checkoutName}
            defaultPhone={checkoutPhone}
            defaultAddress={checkoutAddress}
            defaultCoords={checkoutCoords}
            initialDraft={pendingGroceryListDraft}
            onClose={() => {
              setGroceryListMerchantId(null);
              onClearPendingGroceryListDraft();
            }}
            onRequireAuth={(draft) => {
              setGroceryListMerchantId(null);
              onRequireGroceryListAuth(draft);
            }}
            onSubmitGroceryList={(payload) => {
              const res = onPlaceGroceryListOrder({
                ...payload,
                buyerMerchantId: activeBuyerMerchantId,
                buyerCourierId: activeBuyerCourierId,
              });
              if (res.ok && res.orderId) {
                setGroceryListMerchantId(null);
                onSelectTrackingOrder(res.orderId);
              }
              return res;
            }}
          />
        );
      })()}

      {/* Customer Profile & Saved Addresses Edit Modal */}
      {showEditProfileModal && isCustomerAuthenticated && (
        <CustomerProfileEditModal
          initialName={state.customerName}
          initialPhone={state.customerPhone}
          initialBackupPhone={currentCustomerProfile?.backupPhone}
          initialBio={currentCustomerProfile?.bio}
          accessCode={currentCustomerProfile?.accessCode || ''}
          initialAddress={cleanCustomerAddress}
          initialSavedAddresses={customerSavedAddresses}
          initialActiveAddressId={currentCustomerProfile?.activeAddressId}
          onSave={(payload) => {
            onUpdateCustomerProfile(payload);
            setCheckoutName(payload.name);
            setCheckoutPhone(payload.phone);
            setCheckoutAddress(payload.address);
            setShowEditProfileModal(false);
            showToast('تم حفظ تعديلات بياناتك وعناوينك بنجاح');
          }}
          onClose={() => setShowEditProfileModal(false)}
        />
      )}

      {/* Admin Login Modal (accessible via "دخول الإدارة" in Account tab or 5 logo taps) */}
      {showAdminLogin && (
        <AdminLoginModal
          credentials={resolveAdminCredentials(state.settings)}
          settings={state.settings}
          onUpdateSettings={onUpdateSettings}
          onSuccess={(authenticatedIdentifier) => {
            setShowAdminLogin(false);
            onOpenAdmin(authenticatedIdentifier);
          }}
          onClose={() => setShowAdminLogin(false)}
        />
      )}
      <ShareFeedbackToast
        message={shareToast?.message ?? null}
        isLoading={shareToast?.isLoading}
      />
    </div>
  );
}
