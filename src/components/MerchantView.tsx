import { useEffect, useState } from 'react';
import {
  Store,
  LogOut,
  X,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Home,
  FileText,
  Clapperboard,
  ClipboardList,
  Eye,
  EyeOff,
  Copy,
  Check,
  Settings,
  ShoppingBag,
  Package,
  BarChart3,
} from 'lucide-react';
import type {
  AppState,
  CategoryId,
  ClothingSubCategory,
  GeoCoordinates,
  MerchantBillingPlanType,
  Product,
  SettlementCycle,
  StoreWorkingHours,
} from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import {
  CLOTHING_CATEGORY_ID,
  validateProductClothingSubCategory,
} from '../utils/clothingSubCategories';
import {
  MAX_PRODUCT_IMAGES,
  appendProductImages,
  isMerchantAcceptingOrders,
} from '../utils/marketplace';
import type { ThemeMode } from '../utils/theme';
import { ResilientImage } from './ResilientImage';
import { ThemeToggleButton } from './ThemeToggleButton';
import { MerchantReelsTab } from './MerchantReelsTab';
import { PublishReelModal } from './PublishReelModal';
import { ProductGalleryModal } from './ProductGalleryModal';
import { MerchantIncomingOrdersDrawer } from './MerchantIncomingOrdersDrawer';
import { MerchantOrdersTab } from './MerchantOrdersTab';
import { MerchantProductsTab } from './MerchantProductsTab';
import { MerchantProductFormModal } from './MerchantProductFormModal';
import { MerchantAccountsTab } from './MerchantAccountsTab';
import { FullScreenModal } from './FullScreenModal';
import { SupportWhatsAppCard } from './SupportWhatsAppCard';
import { PushNotificationPromptButton } from './PushNotificationPromptButton';
import { NotificationsBellTray } from './NotificationsBellTray';
import { MerchantBillingPlanSelector } from './MerchantBillingPlanSelector';
import { ShomaliLocationPickerMap } from './ShomaliLocationPickerMap';
import { MerchantExternalDeliveryModal } from './MerchantExternalDeliveryModal';
import { uploadMediaToSupabaseStorage } from '../utils/supabaseDatabase';
import type { ExternalDeliveryOrderInput } from '../utils/externalDelivery';
import {
  maskMerchantAccessCode,
  setProductCoverImage,
} from '../utils/merchantDashboard';
import {
  countMerchantActionableIncomingOrders,
  sortMerchantIncomingOrders,
} from '../utils/prescriptionOrder';
import { getProductMediaImages } from '../utils/productPostMedia';

interface MerchantViewProps {
  state: AppState;
  selectedMerchantId: string;
  theme: ThemeMode;
  currentReelUserId: string;
  notifications?: AppState['pushNotifications'];
  onMarkNotificationRead?: (notificationId: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onToggleTheme: () => void;
  onPublishProduct: (
    product: Omit<Product, 'id'>
  ) => Promise<{ ok: boolean; error?: string; product?: Product }>;
  onUpdateProduct: (
    productId: string,
    updates: Partial<Omit<Product, 'id' | 'merchantId'>>
  ) => Promise<{ ok: boolean; error?: string; product?: Product }>;
  onDeleteProduct: (productId: string, merchantId: string) => void;
  onPublishReel: (payload: {
    id: string;
    merchantId: string;
    productId: string | null;
    videoUrl: string;
    posterUrl?: string;
    caption: string;
    durationSeconds: number;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onUpdateReel: (payload: {
    reelId: string;
    merchantId: string;
    productId: string | null;
    caption: string;
  }) => { ok: boolean; error?: string };
  onDeleteReel: (reelId: string, merchantId: string) => void;
  onToggleReelLike: (reelId: string, userId: string) => void;
  onUpdateMerchantProfile: (
    merchantId: string,
    updates: {
      isOpen?: boolean;
      workingHours?: StoreWorkingHours;
      bio?: string;
      category?: Exclude<CategoryId, 'all'>;
      billingPlan?: MerchantBillingPlanType;
      address?: string;
      coords?: GeoCoordinates;
    }
  ) => void;
  onUpdateMerchantSettlementCycle: (merchantId: string, cycle: SettlementCycle) => void;
  onConfirmOrder: (orderId: string) => void;
  onCreateExternalDeliveryOrder?: (
    merchantId: string,
    input: ExternalDeliveryOrderInput
  ) => Promise<{ ok: boolean; error?: string; orderId?: string; message?: string }>;
  onPreparePrescriptionOrder: (
    orderId: string,
    medicineSubtotal: number
  ) => { ok: boolean; error?: string };
  onRejectPrescriptionByPharmacy: (
    orderId: string,
    reason?: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }> | { ok: boolean; message?: string; error?: string };
  onLogoutAuth: () => void;
  onSwitchRole: () => void;
  onOpenPrivacyPolicy?: () => void;
  onOpenTermsAndConditions?: () => void;
}

type MerchantDashboardTab = 'orders' | 'products' | 'reels' | 'accounts';

async function resizeImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 720;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(objectUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('تعذر معالجة الصورة'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('ملف الصورة غير صالح'));
    };
    img.src = objectUrl;
  });
}

export function MerchantView({
  state,
  selectedMerchantId,
  theme,
  currentReelUserId: _currentReelUserId,
  notifications = [],
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onToggleTheme,
  onPublishProduct,
  onUpdateProduct,
  onDeleteProduct,
  onPublishReel,
  onUpdateReel,
  onDeleteReel,
  onToggleReelLike: _onToggleReelLike,
  onUpdateMerchantProfile,
  onUpdateMerchantSettlementCycle,
  onConfirmOrder,
  onCreateExternalDeliveryOrder,
  onPreparePrescriptionOrder,
  onRejectPrescriptionByPharmacy,
  onLogoutAuth,
  onSwitchRole,
  onOpenPrivacyPolicy,
  onOpenTermsAndConditions,
}: MerchantViewProps) {
  // Products tab (first tab) is the default landing view when opening the merchant account
  const [activeTab, setActiveTab] = useState<MerchantDashboardTab>('products');
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [showPublishReelModal, setShowPublishReelModal] = useState(false);
  const [showExternalDeliveryModal, setShowExternalDeliveryModal] = useState(false);
  const [showIncomingOrdersDrawer, setShowIncomingOrdersDrawer] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [isCodeRevealed, setIsCodeRevealed] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [previewGallery, setPreviewGallery] = useState<{
    product: Product;
    initialSlide?: 'video' | number;
  } | null>(null);

  // Product Form State (Supports both Publish New & Edit Existing)
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState<Exclude<CategoryId, 'all'>>('supermarket');
  const [prodSubCategory, setProdSubCategory] = useState<ClothingSubCategory | ''>('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodDescription, setProdDescription] = useState('');
  const [prodImages, setProdImages] = useState<string[]>([]);
  const [prodError, setProdError] = useState('');
  const [mediaLoading, setMediaLoading] = useState(false);
  const [isSubmittingProduct, setIsSubmittingProduct] = useState(false);

  const [previewPrescriptionUrl, setPreviewPrescriptionUrl] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const merchant = state.merchants.find((m) => m.id === selectedMerchantId);

  const [bioInput, setBioInput] = useState(merchant?.bio ?? '');
  const [categoryInput, setCategoryInput] = useState<Exclude<CategoryId, 'all'>>(
    merchant?.category ?? 'supermarket'
  );
  const [billingPlanInput, setBillingPlanInput] = useState<MerchantBillingPlanType>(
    merchant?.billingPlan ?? 'commission'
  );
  const [addressInput, setAddressInput] = useState(merchant?.address ?? '');
  const [coordsInput, setCoordsInput] = useState<GeoCoordinates | undefined>(merchant?.coords);

  useEffect(() => {
    setBioInput(merchant?.bio ?? '');
    setCategoryInput(merchant?.category ?? 'supermarket');
    setBillingPlanInput(merchant?.billingPlan ?? 'commission');
    setAddressInput(merchant?.address ?? '');
    setCoordsInput(merchant?.coords);
  }, [
    merchant?.id,
    merchant?.bio,
    merchant?.category,
    merchant?.billingPlan,
    merchant?.address,
    merchant?.coords,
  ]);

  if (!merchant) {
    return (
      <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#0B1120] flex items-center justify-center p-6 text-center">
        <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-8 space-y-4">
          <Store className="w-12 h-12 text-slate-400 mx-auto" aria-hidden="true" />
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            تعذر تحميل بيانات المتجر
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            يرجى تسجيل الدخول بحساب المتجر مرة أخرى.
          </p>
          <button
            type="button"
            onClick={onSwitchRole}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white font-extrabold cursor-pointer"
          >
            الرجوع للسوق
          </button>
        </div>
      </div>
    );
  }

  const availability = isMerchantAcceptingOrders(merchant);
  const isManuallyOpen = merchant.isOpen !== false;
  const rawAccessCode = merchant.accessCode || '';
  const displayAccessCode = rawAccessCode
    ? maskMerchantAccessCode(rawAccessCode, isCodeRevealed)
    : 'غير محدد';

  if (state.settings.isAppPaused) {
    return (
      <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#0B1120] flex items-center justify-center p-6 text-center transition-colors duration-200">
        <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-8 space-y-4">
          <AlertTriangle className="w-12 h-12 text-[#C99535] dark:text-[#F5D076] mx-auto" aria-hidden="true" />
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">التطبيق متوقف مؤقتاً</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            تم إيقاف التطبيق مؤقتاً من لوحة تحكم الإدارة.
          </p>
          <button
            type="button"
            onClick={onSwitchRole}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white font-extrabold cursor-pointer"
          >
            الرجوع لصفحة البداية
          </button>
        </div>
      </div>
    );
  }

  const rawMerchantOrders = state.orders.filter((o) => o.merchantId === merchant.id);
  const merchantOrders = sortMerchantIncomingOrders(rawMerchantOrders);
  const actionableIncomingCount = countMerchantActionableIncomingOrders(rawMerchantOrders);
  const merchantProducts = state.products.filter((p) => p.merchantId === merchant.id);

  const notify = (msg: string) => {
    setSuccessMsg(msg);
    window.setTimeout(() => setSuccessMsg((cur) => (cur === msg ? '' : cur)), 3500);
  };

  const handleCopyAccessCode = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rawAccessCode);
      }
    } catch {
      // Clipboard fallback silently ignored in restricted iframes
    }
    setCopiedCode(true);
    notify('تم نسخ الرمز الخاص بالحساب');
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const openNewProductModal = () => {
    setEditingProductId(null);
    setProdName('');
    setProdCategory(merchant.category);
    setProdSubCategory('');
    setProdPrice('');
    setProdDescription('');
    setProdImages([]);
    setProdError('');
    setShowProductModal(true);
  };

  const openEditProductModal = (product: Product) => {
    const existingImages = getProductMediaImages(product);
    setEditingProductId(product.id);
    setProdName(product.name);
    setProdCategory(product.category);
    setProdSubCategory(
      product.category === CLOTHING_CATEGORY_ID ? (product.subCategory ?? '') : ''
    );
    setProdPrice(String(product.price));
    setProdDescription(product.description ?? '');
    setProdImages(existingImages.length > 0 ? existingImages : [product.image]);
    setProdError('');
    setShowProductModal(true);
  };

  const handleChangeProductCategory = (nextCategory: Exclude<CategoryId, 'all'>) => {
    setProdCategory(nextCategory);
    if (nextCategory !== CLOTHING_CATEGORY_ID) {
      setProdSubCategory('');
    }
    setProdError('');
  };

  const handleChangeProductSubCategory = (nextSubCategory: ClothingSubCategory) => {
    setProdSubCategory(nextSubCategory);
    setProdError('');
  };

  const handleUploadMultipleImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setProdError('');
    const remainingSlots = Math.max(0, MAX_PRODUCT_IMAGES - prodImages.length);
    if (remainingSlots === 0) {
      setProdError(`تم الوصول للحد الأقصى لصور المنتج (${MAX_PRODUCT_IMAGES} صور)`);
      e.target.value = '';
      return;
    }
    setMediaLoading(true);
    try {
      const incomingFiles = Array.from(files).slice(0, remainingSlots);
      const processed: string[] = [];
      for (const file of incomingFiles) {
        const dataUrl = await resizeImageFileToDataUrl(file);
        const uploaded = await uploadMediaToSupabaseStorage('products', dataUrl, merchant.id);
        if (!uploaded.ok) {
          throw new Error(uploaded.error);
        }
        processed.push(uploaded.publicUrl);
      }
      setProdImages((prev) => appendProductImages(prev, processed, MAX_PRODUCT_IMAGES).images);
      if (files.length > remainingSlots) {
        setProdError(`تمت إضافة ${incomingFiles.length} صور فقط لأن الحد الأقصى للمنتج ${MAX_PRODUCT_IMAGES} صور`);
      }
    } catch (err) {
      setProdError(err instanceof Error ? err.message : 'حدث خطأ أثناء رفع الصور');
    } finally {
      setMediaLoading(false);
      e.target.value = '';
    }
  };

  const handleRemoveProductImage = (index: number) => {
    setProdImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSetCoverProductImage = (index: number) => {
    setProdImages((prev) => setProductCoverImage(prev, index));
  };

  const handleProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingProduct || mediaLoading) return;

    const numericPrice = Math.round(Number(prodPrice));
    if (!prodName.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      setProdError('أدخل اسم المنتج وسعراً صحيحاً بالدينار العراقي');
      return;
    }
    const subCategoryCheck = validateProductClothingSubCategory(prodCategory, prodSubCategory);
    if (!subCategoryCheck.ok) {
      setProdError(subCategoryCheck.error ?? 'يرجى اختيار القسم الفرعي للملابس قبل الحفظ');
      return;
    }
    if (prodImages.length === 0) {
      setProdError('يرجى إضافة صورة واحدة على الأقل للمنتج');
      return;
    }

    setProdError('');
    setIsSubmittingProduct(true);
    try {
      // Ensure every product image is uploaded to Supabase Storage (never raw base64 in products table)
      const verifiedImageUrls: string[] = [];
      for (let idx = 0; idx < prodImages.length; idx += 1) {
        const img = prodImages[idx];
        if (img.startsWith('data:')) {
          const uploaded = await uploadMediaToSupabaseStorage(
            'products',
            img,
            `${merchant.id}-img${idx + 1}`
          );
          if (!uploaded.ok) {
            setProdError(uploaded.error);
            return;
          }
          verifiedImageUrls.push(uploaded.publicUrl);
        } else {
          verifiedImageUrls.push(img);
        }
      }
      setProdImages(verifiedImageUrls);

      if (editingProductId) {
        const result = await onUpdateProduct(editingProductId, {
          name: prodName.trim(),
          price: numericPrice,
          category: prodCategory,
          subCategory: subCategoryCheck.normalizedSubCategory,
          image: verifiedImageUrls[0],
          images: verifiedImageUrls,
          description: prodDescription.trim() || undefined,
        });
        if (!result.ok) {
          setProdError(result.error ?? 'تعذر حفظ تعديلات المنتج في Supabase');
          return;
        }
        setEditingProductId(null);
        setShowProductModal(false);
        notify('تم تحديث بيانات المنتج وحفظه في قاعدة البيانات بنجاح');
      } else {
        const result = await onPublishProduct({
          merchantId: merchant.id,
          name: prodName.trim(),
          price: numericPrice,
          category: prodCategory,
          subCategory: subCategoryCheck.normalizedSubCategory,
          image: verifiedImageUrls[0],
          images: verifiedImageUrls,
          description: prodDescription.trim() || undefined,
          isAvailable: true,
        });
        if (!result.ok) {
          setProdError(result.error ?? 'تعذر حفظ المنتج في Supabase');
          return;
        }
        setShowProductModal(false);
        setActiveTab('products');
        notify('تم نشر المنتج الجديد وحفظه في قاعدة البيانات بنجاح');
      }

      setProdName('');
      setProdCategory(merchant.category);
      setProdSubCategory('');
      setProdPrice('');
      setProdDescription('');
      setProdImages([]);
      setProdError('');
    } catch (err) {
      setProdError(
        err instanceof Error
          ? err.message
          : 'حدث خطأ غير متوقع أثناء حفظ المنتج في قاعدة البيانات'
      );
    } finally {
      setIsSubmittingProduct(false);
    }
  };

  const handleToggleStoreOpen = () => {
    const nextOpen = !isManuallyOpen;
    onUpdateMerchantProfile(merchant.id, { isOpen: nextOpen });
    notify(
      nextOpen
        ? 'تم فتح المتجر الآن ويمكن للزبائن إرسال الطلبات'
        : 'تم إغلاق المتجر مؤقتاً ولن يستقبل طلبات جديدة'
    );
  };

  const handleSaveStoreBio = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateMerchantProfile(merchant.id, {
      bio: bioInput.trim(),
      category: categoryInput,
      billingPlan: billingPlanInput,
      address: addressInput.trim() || merchant.address,
      coords: coordsInput,
    });
    setShowSettingsModal(false);
    notify('تم حفظ إعدادات المتجر والقسم وموقعه والباقة المالية بنجاح');
  };

  const getCategoryLabel = (catId: Exclude<CategoryId, 'all'>) =>
    CATEGORIES.find((c) => c.id === catId)?.label ?? catId;

  const navTabs: Array<{
    id: MerchantDashboardTab;
    label: string;
    mobileLabel: string;
    icon: typeof ShoppingBag;
    badge?: number;
  }> = [
    {
      id: 'products',
      label: 'المنتجات',
      mobileLabel: 'المنتجات',
      icon: Package,
    },
    {
      id: 'reels',
      label: 'الريلز',
      mobileLabel: 'الريلز',
      icon: Clapperboard,
    },
    {
      id: 'orders',
      label: 'الطلبات الواردة',
      mobileLabel: 'الطلبات',
      icon: ShoppingBag,
      badge: actionableIncomingCount,
    },
    {
      id: 'accounts',
      label: 'الحسابات',
      mobileLabel: 'الحسابات',
      icon: BarChart3,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-[#0B1120] pb-12 transition-colors duration-200">
      {/* Clean Single-Row Top Bar (No text clipping on mobile) */}
      <header className="bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 transition-colors">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5">
          {/* Brand Title: Clear "لوحة التاجر" */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2B7AE4] to-[#083B9C] text-white flex items-center justify-center shrink-0">
              <Store className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <h1
              data-testid="merchant-topbar-title"
              className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white whitespace-nowrap shrink-0"
            >
              لوحة التاجر
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500 font-bold">
                {' '}· شوملي مول
              </span>
            </h1>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <NotificationsBellTray
              audience="merchant"
              activeUserId={merchant.id}
              notifications={notifications}
              badgeCountOverride={actionableIncomingCount}
              onMarkRead={(id) => onMarkNotificationRead?.(id)}
              onMarkAllRead={() => onMarkAllNotificationsRead?.()}
              onSelectOrder={() => setActiveTab('orders')}
            />

            <button
              type="button"
              data-testid="merchant-incoming-orders-bell"
              onClick={() => setShowIncomingOrdersDrawer(true)}
              aria-label={`قائمة الطلبات الواردة للمتجر (${merchantOrders.length})`}
              title="عرض سريع للطلبات الواردة"
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#1D63D8] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <ClipboardList className="w-4 h-4 sm:w-4.5 sm:h-4.5" aria-hidden="true" />
              {actionableIncomingCount > 0 && (
                <span
                  data-testid="merchant-incoming-orders-bell-badge"
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-extrabold flex items-center justify-center leading-none ring-2 ring-white dark:ring-[#11192C]"
                >
                  {actionableIncomingCount > 99 ? '99+' : actionableIncomingCount}
                </span>
              )}
            </button>

            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

            <button
              type="button"
              onClick={onSwitchRole}
              aria-label="الرجوع لصفحة البداية"
              className="w-9 h-9 sm:w-auto sm:h-10 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">البداية</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-5 space-y-4 sm:space-y-5">
        {merchant.status !== 'approved' && (
          <div
            role="alert"
            className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 rounded-2xl p-3.5 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-bold"
          >
            حالة متجرك حالياً:{' '}
            {merchant.status === 'pending'
              ? 'معلق بانتظار موافقة إدارة شوملي مول'
              : 'محظور من الإدارة'}
            . لن تظهر منتجاتك للزبائن حتى يتم القبول.
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="bg-emerald-600 text-white rounded-2xl px-4 py-3 flex items-center gap-2 font-bold text-xs sm:text-sm shadow-xs"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            data-testid="merchant-dashboard-error-banner"
            className="bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-2 font-bold text-xs sm:text-sm shadow-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              <span className="break-words">{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              aria-label="إغلاق رسالة الخطأ"
              className="p-1 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <PushNotificationPromptButton audience="merchant" activeUserId={merchant.id} />

        {/* Compact Partner Store Strip: Identity + Open/Close Toggle Switch + Masked Access Code + Settings Gear */}
        <section
          data-testid="merchant-profile-strip"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3.5"
        >
          {/* Row 1: Avatar + Store Name + Store Open/Closed Toggle Switch */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <ResilientImage
                src={merchant.image}
                alt={merchant.storeName}
                data-testid="merchant-store-avatar"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                  {merchant.storeName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {getCategoryLabel(merchant.category)} · {merchant.ownerName}
                </p>
              </div>
            </div>

            {/* Compact Tactile Store Open / Close Toggle Switch */}
            <div className="flex items-center gap-2 shrink-0">
              <span
                data-testid="merchant-status-badge"
                className={`text-xs font-extrabold whitespace-nowrap ${
                  availability.open
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {availability.open ? 'مفتوح الآن' : 'مغلق مؤقتاً'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isManuallyOpen}
                aria-label={isManuallyOpen ? 'إغلاق المتجر مؤقتاً' : 'فتح المتجر لاستقبال الطلبات'}
                data-testid="merchant-header-open-toggle"
                onClick={handleToggleStoreOpen}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D63D8] focus-visible:ring-offset-1 ${
                  isManuallyOpen
                    ? 'bg-emerald-500'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
                    isManuallyOpen ? '-translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Row 2: Masked Access Code (Eye + Copy) & Store Settings Gear Button (Single-Line on 390px) */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/90 flex items-center justify-between gap-2">
            {/* Masked Access Code Control */}
            <div className="flex items-center gap-1 sm:gap-1.5 text-xs text-slate-600 dark:text-slate-300 min-w-0">
              <KeyRound className="w-3.5 h-3.5 text-[#C99535] shrink-0" aria-hidden="true" />
              <span className="font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                <span className="hidden min-[400px]:inline">رمز الحساب:</span>
                <span className="min-[400px]:hidden">الرمز:</span>
              </span>
              <span
                data-testid="merchant-access-code-badge"
                className="font-mono-num font-extrabold text-slate-900 dark:text-white tracking-wider shrink-0"
                dir="ltr"
              >
                {displayAccessCode}
              </span>
              <button
                type="button"
                data-testid="toggle-merchant-access-code"
                onClick={() => setIsCodeRevealed((prev) => !prev)}
                aria-label={isCodeRevealed ? 'إخفاء رمز الحساب' : 'إظهار رمز الحساب'}
                title={isCodeRevealed ? 'إخفاء الرمز' : 'إظهار الرمز'}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                {isCodeRevealed ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                data-testid="copy-merchant-access-code"
                onClick={handleCopyAccessCode}
                aria-label="نسخ رمز الحساب"
                title="نسخ الرمز"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-[#1D63D8] dark:text-slate-400 dark:hover:text-[#60A5FA] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                {copiedCode ? (
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Settings Button (Opens Bio & Store Settings Modal) */}
            <button
              type="button"
              data-testid="merchant-open-settings-btn"
              onClick={() => {
                setBioInput(merchant.bio ?? '');
                setShowSettingsModal(true);
              }}
              className="h-9 px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>إعدادات المتجر</span>
            </button>
          </div>
        </section>

        {/* 4 Main Navigation Tabs: المنتجات | الريلز | الطلبات الواردة | الحسابات */}
        <nav
          aria-label="تبويبات التاجر"
          data-testid="merchant-tabs-nav"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-1.5 grid grid-cols-4 gap-1 sm:gap-1.5"
        >
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`merchant-tab-${tab.id}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-1.5 sm:px-3 rounded-xl font-extrabold text-[11px] sm:text-sm flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-all min-w-0 whitespace-nowrap ${
                  isActive
                    ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="hidden sm:block w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.mobileLabel}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono-num font-extrabold flex items-center justify-center leading-none ${
                      isActive
                        ? 'bg-white/25 text-white'
                        : 'bg-red-600 text-white'
                    }`}
                  >
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active Tab Content */}
        {activeTab === 'orders' ? (
          <MerchantOrdersTab
            merchant={merchant}
            orders={merchantOrders}
            actionableCount={actionableIncomingCount}
            onOpenExternalDelivery={
              onCreateExternalDeliveryOrder
                ? () => setShowExternalDeliveryModal(true)
                : undefined
            }
            onConfirmOrder={onConfirmOrder}
            onPreparePrescriptionOrder={onPreparePrescriptionOrder}
            onRejectPrescriptionByPharmacy={onRejectPrescriptionByPharmacy}
            onPreviewPrescription={(url) => setPreviewPrescriptionUrl(url)}
            onNotify={notify}
          />
        ) : activeTab === 'products' ? (
          <MerchantProductsTab
            products={merchantProducts}
            onOpenNewProduct={openNewProductModal}
            onEditProduct={openEditProductModal}
            onDeleteProduct={(productId) => {
              onDeleteProduct(productId, merchant.id);
              notify('تم حذف المنتج من متجرك');
            }}
            onToggleProductAvailability={async (product, nextAvailable) => {
              setErrorMsg('');
              const res = await onUpdateProduct(product.id, { isAvailable: nextAvailable });
              if (!res.ok) {
                setErrorMsg(res.error ?? 'تعذر تحديث توفر المنتج في Supabase');
                return;
              }
              notify(
                nextAvailable
                  ? `تم تفعيل توفر «${product.name}» للزبائن`
                  : `تم تحديد «${product.name}» كـ نفذت الكمية`
              );
            }}
            onToggleProductPin={async (product, nextPinned) => {
              setErrorMsg('');
              const res = await onUpdateProduct(product.id, { isPinned: nextPinned });
              if (!res.ok) {
                setErrorMsg(res.error ?? 'تعذر تحديث تثبيت المنتج في Supabase');
                return;
              }
              notify(
                nextPinned
                  ? `تم تثبيت «${product.name}» في أعلى قائمة منتجات متجرك`
                  : `تم إلغاء تثبيت «${product.name}»`
              );
            }}
            onPreviewProduct={(prod) => setPreviewGallery({ product: prod, initialSlide: 0 })}
          />
        ) : activeTab === 'reels' ? (
          <MerchantReelsTab
            state={state}
            merchant={merchant}
            merchantProducts={merchantProducts}
            isProductModalOpen={Boolean(previewGallery)}
            onOpenPublishReel={() => setShowPublishReelModal(true)}
            onViewProduct={(prod) => setPreviewGallery({ product: prod, initialSlide: 0 })}
            onUpdateReel={onUpdateReel}
            onDeleteReel={onDeleteReel}
            onNotify={notify}
          />
        ) : (
          <MerchantAccountsTab
            merchant={merchant}
            orders={state.orders}
            settlementHistory={state.settlementHistory ?? []}
            theme={theme}
            onUpdateSettlementCycle={onUpdateMerchantSettlementCycle}
            onNotify={notify}
          />
        )}

        {/* Dedicated Partner WhatsApp Support (Single Support Card + Quiet Legal Links) */}
        <div className="space-y-2.5">
          <SupportWhatsAppCard audience="partner" settings={state.settings} />

          {(onOpenPrivacyPolicy || onOpenTermsAndConditions) && (
            <div
              data-testid="merchant-quiet-legal-links"
              className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400"
            >
              {onOpenPrivacyPolicy && (
                <button
                  type="button"
                  data-testid="merchant-privacy-link"
                  onClick={onOpenPrivacyPolicy}
                  className="font-semibold hover:text-[#1D63D8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                >
                  سياسة الخصوصية
                </button>
              )}
              {onOpenPrivacyPolicy && onOpenTermsAndConditions && (
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
              )}
              {onOpenTermsAndConditions && (
                <button
                  type="button"
                  data-testid="merchant-terms-link"
                  onClick={onOpenTermsAndConditions}
                  className="font-semibold hover:text-[#1D63D8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                >
                  الشروط والأحكام
                </button>
              )}
            </div>
          )}
        </div>

        {/* Full-Width Bottom Logout Action */}
        <div className="pt-1 pb-2">
          <button
            type="button"
            data-testid="merchant-logout-btn"
            onClick={onLogoutAuth}
            aria-label="تسجيل الخروج"
            className="w-full min-h-[48px] h-12 rounded-2xl bg-red-50 hover:bg-red-100 active:scale-[0.99] border border-red-200/90 text-red-700 dark:bg-red-950/45 dark:hover:bg-red-950/70 dark:border-red-800/75 dark:text-red-300 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all shadow-2xs"
          >
            <LogOut className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </main>

      {/* Store Settings Modal (Contains Store Bio so it doesn't clutter the dashboard) */}
      {showSettingsModal && (
        <FullScreenModal
          onClose={() => setShowSettingsModal(false)}
          ariaLabelledBy="merchant-settings-modal-title"
          testId="merchant-settings-modal"
          maxWidthClass="sm:max-w-md"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center justify-between gap-3">
                <h2
                  id="merchant-settings-modal-title"
                  className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
                >
                  <Settings className="w-4.5 h-4.5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                  <span>إعدادات المتجر</span>
                </h2>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق إعدادات المتجر"
                  className="min-w-[40px] min-h-[40px] w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleSaveStoreBio} className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="store-bio"
                      className="block text-xs font-extrabold text-slate-700 dark:text-slate-200"
                    >
                      نبذة تعريفية للمتجر
                    </label>
                    <textarea
                      id="store-bio"
                      data-testid="merchant-store-bio-input"
                      rows={3}
                      value={bioInput}
                      onChange={(e) => setBioInput(e.target.value)}
                      placeholder="اكتب نبذة مختصرة تظهر للزبائن في صفحة متجرك"
                      className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm leading-relaxed focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none resize-none"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      تظهر هذه النبذة في تبويب «حول المتجر» عند زيارة الزبائن لصفحتك.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="merchant-settings-category"
                      className="block text-xs font-extrabold text-slate-700 dark:text-slate-200"
                    >
                      قسم المتجر
                    </label>
                    <select
                      id="merchant-settings-category"
                      data-testid="merchant-settings-category-select"
                      value={categoryInput}
                      onChange={(e) =>
                        setCategoryInput(e.target.value as Exclude<CategoryId, 'all'>)
                      }
                      className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
                    >
                      {CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      يُحدد هذا الخيار ظهور متجرك في تصنيفات السوق والباقة المالية المناسبة له.
                    </p>
                  </div>

                  <MerchantBillingPlanSelector
                    value={billingPlanInput}
                    onChange={setBillingPlanInput}
                    category={categoryInput}
                    storeType={categoryInput === merchant.category ? merchant.storeType : undefined}
                    merchant={merchant}
                    testIdPrefix="merchant-settings-billing-plan"
                  />

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <label
                      htmlFor="merchant-settings-address"
                      className="block text-xs font-extrabold text-slate-700 dark:text-slate-200"
                    >
                      المنطقة / الحي (عنوان المتجر)
                    </label>
                    <input
                      id="merchant-settings-address"
                      data-testid="merchant-settings-address-input"
                      type="text"
                      value={addressInput}
                      onChange={(e) => setAddressInput(e.target.value)}
                      placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
                      className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none"
                    />
                    <ShomaliLocationPickerMap
                      value={coordsInput}
                      onChange={(coords, resolved) => {
                        setCoordsInput(coords);
                        if (!addressInput.trim()) {
                          setAddressInput(resolved.nearestNeighborhood);
                        }
                      }}
                      pinLabel={merchant.storeName}
                      gpsButtonLabel="تحديد موقع المتجر (GPS)"
                      helperText="اضغط على موقع متجرك على الخريطة أو استخدم القمر الصناعي لتثبيت موقع الاستلام للمندوبين بدقة."
                      heightClass="h-52"
                      testIdPrefix="merchant-settings-location"
                    />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <strong className="text-slate-700 dark:text-slate-200">رقم الهاتف:</strong>{' '}
                      <span className="font-mono-num" dir="ltr">{merchant.phone}</span>
                    </p>
                  </div>
                </div>

                <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 flex items-center gap-2">
                  <button
                    type="submit"
                    data-testid="merchant-save-bio-btn"
                    className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm cursor-pointer shadow-xs transition-all"
                  >
                    حفظ التغييرات
                  </button>
                  <button
                    type="button"
                    onClick={requestClose}
                    className="h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer transition-colors"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            </>
          )}
        </FullScreenModal>
      )}

      {/* Publish New / Edit Product Modal (100% Solid Full-Screen White Background) */}
      {showProductModal && (
        <MerchantProductFormModal
          isEditing={Boolean(editingProductId)}
          prodName={prodName}
          prodCategory={prodCategory}
          prodSubCategory={prodSubCategory}
          prodPrice={prodPrice}
          prodDescription={prodDescription}
          prodImages={prodImages}
          mediaLoading={mediaLoading}
          isSubmitting={isSubmittingProduct}
          prodError={prodError}
          onChangeName={setProdName}
          onChangeCategory={handleChangeProductCategory}
          onChangeSubCategory={handleChangeProductSubCategory}
          onChangePrice={setProdPrice}
          onChangeDescription={setProdDescription}
          onUploadImages={handleUploadMultipleImages}
          onRemoveImage={handleRemoveProductImage}
          onSetCoverImage={handleSetCoverProductImage}
          onSubmit={handleProductSubmit}
          onClose={() => {
            if (isSubmittingProduct) return;
            setShowProductModal(false);
            setEditingProductId(null);
          }}
        />
      )}

      {/* Incoming Orders Slide-Over Drawer (Quick Access from Top Bell Icon) */}
      <MerchantIncomingOrdersDrawer
        merchant={merchant}
        isOpen={showIncomingOrdersDrawer}
        onClose={() => setShowIncomingOrdersDrawer(false)}
        orders={merchantOrders}
        actionableCount={actionableIncomingCount}
        onConfirmOrder={onConfirmOrder}
        onPreparePrescriptionOrder={onPreparePrescriptionOrder}
        onRejectPrescriptionByPharmacy={onRejectPrescriptionByPharmacy}
        onPreviewPrescription={(url) => setPreviewPrescriptionUrl(url)}
        onNotify={notify}
      />

      {/* Full-size Prescription Image Preview Modal */}
      {previewPrescriptionUrl && (
        <FullScreenModal
          onClose={() => setPreviewPrescriptionUrl(null)}
          ariaLabel="معاينة صورة الوصفة الطبية"
          zIndexClass="z-[75]"
          maxWidthClass="sm:max-w-2xl"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center justify-between gap-3">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2 leading-snug break-words">
                  <FileText className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>صورة الوصفة الطبية المرسلة</span>
                </h3>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق المعاينة"
                  className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 bg-slate-100 dark:bg-slate-900 flex items-center justify-center">
                <img
                  src={previewPrescriptionUrl}
                  alt="الوصفة الطبية"
                  className="max-h-full max-w-full w-auto object-contain rounded-xl"
                />
              </div>
            </>
          )}
        </FullScreenModal>
      )}

      {showPublishReelModal && (
        <PublishReelModal
          merchant={merchant}
          merchantProducts={merchantProducts}
          onClose={() => setShowPublishReelModal(false)}
          onPublishReel={async (payload) => {
            const res = await onPublishReel(payload);
            if (res.ok) {
              setActiveTab('reels');
              notify('تم نشر الريلز الجديد بنجاح وسيظهر لجميع الزبائن في قسم ريلز!');
            }
            return res;
          }}
        />
      )}

      {showExternalDeliveryModal && onCreateExternalDeliveryOrder && (
        <MerchantExternalDeliveryModal
          merchant={merchant}
          settings={state.settings}
          onClose={() => setShowExternalDeliveryModal(false)}
          onSubmit={async (input) => {
            const res = await onCreateExternalDeliveryOrder(merchant.id, input);
            if (res.ok) {
              setActiveTab('orders');
              notify(
                res.message ??
                  'تم إرسال طلب التوصيل الخارجي إلى أقرب مندوب متاح بنجاح'
              );
            }
            return res;
          }}
        />
      )}

      {previewGallery && (() => {
        const liveProduct =
          state.products.find((p) => p.id === previewGallery.product.id) ??
          previewGallery.product;
        const targetMerchant =
          state.merchants.find((m) => m.id === liveProduct.merchantId) ?? merchant;
        return (
          <ProductGalleryModal
            product={liveProduct}
            merchant={targetMerchant}
            merchantName={targetMerchant.storeName}
            productReviews={state.productReviews}
            initialSlide={previewGallery.initialSlide}
            isStoreOpen={targetMerchant.isOpen !== false}
            browseOnly
            zIndexClass="z-[90]"
            onEditProduct={(prod) => openEditProductModal(prod)}
            onClose={() => setPreviewGallery(null)}
          />
        );
      })()}
    </div>
  );
}
