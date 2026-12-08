import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  ImagePlus,
  KeyRound,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppState,
  CategoryId,
  GeoCoordinates,
  Merchant,
  MerchantBillingPlanType,
  MerchantStatus,
  SettlementCycle,
} from '../../types/marketplace';
import { CATEGORIES } from '../../data/seedData';
import { formatIQD } from '../../utils/marketplace';
import { analyzeMerchantDeletionImpact } from '../../utils/accountDeletion';
import { normalizeAccessCode } from '../../utils/accountCode';
import {
  buildMerchantCredentialsShareMessage,
  buildMerchantWhatsAppCredentialsUrl,
  copyTextToClipboard,
  generateUniqueMerchantAccessCode,
  getEffectiveMerchantAccessCode,
  validateAdminMerchantAccessCode,
  type MerchantCredentialsSummary,
} from '../../utils/merchantCredentials';
import {
  DUPLICATE_PHONE_ERROR_MESSAGE,
  checkPhoneDuplicateInState,
  checkPhoneDuplicateInSupabase,
} from '../../utils/phoneUniqueness';
import { normalizeDigits } from '../../utils/cards';
import { getMerchantBillingSummary } from '../../utils/merchantBillingPlan';
import { uploadMediaToSupabaseStorage } from '../../utils/supabaseDatabase';
import { FullScreenModal } from '../FullScreenModal';
import { MerchantBillingPlanSelector } from '../MerchantBillingPlanSelector';
import { ShomaliLocationPickerMap } from '../ShomaliLocationPickerMap';
import { AccountDeleteConfirmModal } from './AccountDeleteConfirmModal';
import {
  AdminMerchantManageModal,
  type MerchantAdminActionResult,
} from './AdminMerchantManageModal';

interface AdminMerchantsSectionProps {
  state: AppState;
  onUpdateMerchantStatus: (
    merchantId: string,
    status: MerchantStatus
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onToggleMerchantVerified: (
    merchantId: string,
    isVerified: boolean
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onUpdateMerchantCommission: (
    merchantId: string,
    commissionRatePercent: number | undefined
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onUpdateMerchantBillingPlan: (
    merchantId: string,
    billingPlan: MerchantBillingPlanType
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onSaveMerchantBillingConfig: (
    merchantId: string,
    config: {
      billingPlan: MerchantBillingPlanType;
      commissionRatePercent: number | undefined;
    }
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onActivateMerchantSubscription: (
    merchantId: string
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onUpdateMerchantSettlementCycle: (
    merchantId: string,
    cycle: SettlementCycle
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onAddMerchant: (
    merchant: Omit<Merchant, 'id' | 'rating' | 'ratingCount' | 'walletBalance' | 'todaySales'>
  ) =>
    | { ok: boolean; merchant?: Merchant; error?: string }
    | Promise<{ ok: boolean; merchant?: Merchant; error?: string }>;
  onUpdateMerchantAccessCode: (
    merchantId: string,
    newAccessCode: string
  ) =>
    | { ok: boolean; accessCode?: string; message?: string; error?: string }
    | Promise<{ ok: boolean; accessCode?: string; message?: string; error?: string }>;
  onDeleteMerchant: (merchantId: string) => void | Promise<void>;
}

type MerchantFilter = 'all' | 'approved' | 'pending' | 'blocked' | 'verified';

type StorePickerOptionId = Exclude<CategoryId, 'all'> | 'bakery' | 'library';

interface StorePickerOption {
  id: StorePickerOptionId;
  label: string;
  category: Exclude<CategoryId, 'all'>;
  storeType?: string;
}

const STORE_PICKER_OPTIONS: StorePickerOption[] = [
  ...CATEGORIES.filter((c) => c.id !== 'all').map((c) => ({
    id: c.id as Exclude<CategoryId, 'all'>,
    label: c.label,
    category: c.id as Exclude<CategoryId, 'all'>,
  })),
  {
    id: 'bakery',
    label: 'مخبز',
    category: 'supermarket',
    storeType: 'مخبز',
  },
  {
    id: 'library',
    label: 'مكتبة',
    category: 'supermarket',
    storeType: 'مكتبة',
  },
];

export function AdminMerchantsSection({
  state,
  onUpdateMerchantStatus,
  onToggleMerchantVerified,
  onUpdateMerchantCommission,
  onUpdateMerchantBillingPlan: _onUpdateMerchantBillingPlan,
  onSaveMerchantBillingConfig,
  onActivateMerchantSubscription,
  onUpdateMerchantSettlementCycle,
  onAddMerchant,
  onUpdateMerchantAccessCode,
  onDeleteMerchant,
}: AdminMerchantsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<MerchantFilter>('all');

  // Single consolidated management modal
  const [managingMerchantId, setManagingMerchantId] = useState<string | null>(null);
  const managingMerchant = useMemo(
    () => state.merchants.find((m) => m.id === managingMerchantId) ?? null,
    [state.merchants, managingMerchantId]
  );

  // Delete confirmation modal
  const [deletingMerchantId, setDeletingMerchantId] = useState<string | null>(null);
  const deletingMerchantImpact = useMemo(
    () => (deletingMerchantId ? analyzeMerchantDeletionImpact(state, deletingMerchantId) : null),
    [state, deletingMerchantId]
  );

  // Add merchant modal state
  const [showAddMerchant, setShowAddMerchant] = useState(false);
  const [newStoreName, setNewStoreName] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAccessCode, setNewAccessCode] = useState('');
  const [newStoreOptionId, setNewStoreOptionId] = useState<StorePickerOptionId>('restaurants');
  const [newBillingPlan, setNewBillingPlan] = useState<MerchantBillingPlanType>('commission');
  const [newAddress, setNewAddress] = useState('');
  const [newCoords, setNewCoords] = useState<GeoCoordinates | undefined>(undefined);
  const [newLogoFile, setNewLogoFile] = useState<File | null>(null);
  const [newLogoPreviewUrl, setNewLogoPreviewUrl] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [addError, setAddError] = useState('');
  const [remoteAddDuplicateError, setRemoteAddDuplicateError] = useState('');
  const [addSubmitting, setAddSubmitting] = useState(false);

  // Post-creation credentials confirmation modal
  const [createdCredentials, setCreatedCredentials] = useState<MerchantCredentialsSummary | null>(
    null
  );
  const [copiedCreatedCredentials, setCopiedCreatedCredentials] = useState(false);

  const selectedStoreOption = useMemo(
    () =>
      STORE_PICKER_OPTIONS.find((opt) => opt.id === newStoreOptionId) ?? STORE_PICKER_OPTIONS[0],
    [newStoreOptionId]
  );

  // Clean up object URL when logo changes or unmounts
  useEffect(() => {
    return () => {
      if (newLogoPreviewUrl && newLogoPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(newLogoPreviewUrl);
      }
    };
  }, [newLogoPreviewUrl]);

  // Live phone duplicate check for Add Merchant modal
  const liveLocalAddDuplicateError = useMemo(() => {
    const digits = normalizeDigits(newPhone);
    if (digits.length < 10) return '';
    const check = checkPhoneDuplicateInState(state, newPhone);
    return check.isDuplicate ? (check.error ?? DUPLICATE_PHONE_ERROR_MESSAGE) : '';
  }, [state, newPhone]);

  useEffect(() => {
    if (!showAddMerchant) {
      setRemoteAddDuplicateError('');
      return;
    }
    const digits = normalizeDigits(newPhone);
    if (liveLocalAddDuplicateError || !/^07\d{9}$/.test(digits)) {
      setRemoteAddDuplicateError('');
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const remoteCheck = await checkPhoneDuplicateInSupabase(digits);
      if (!cancelled) {
        setRemoteAddDuplicateError(
          remoteCheck.isDuplicate ? (remoteCheck.error ?? DUPLICATE_PHONE_ERROR_MESSAGE) : ''
        );
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showAddMerchant, newPhone, liveLocalAddDuplicateError]);

  const effectiveAddPhoneDuplicateError = liveLocalAddDuplicateError || remoteAddDuplicateError;

  const categoryLabelMap = useMemo(
    () => new Map(CATEGORIES.map((c) => [c.id, c.label])),
    []
  );

  const filterCounts = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let blocked = 0;
    let verified = 0;
    for (const m of state.merchants) {
      if (m.status === 'approved') approved++;
      if (m.status === 'pending') pending++;
      if (m.status === 'blocked') blocked++;
      if (m.isVerified) verified++;
    }
    return {
      all: state.merchants.length,
      approved,
      pending,
      blocked,
      verified,
    };
  }, [state.merchants]);

  const filteredMerchants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.merchants.filter((m) => {
      if (filter === 'approved' && m.status !== 'approved') return false;
      if (filter === 'pending' && m.status !== 'pending') return false;
      if (filter === 'blocked' && m.status !== 'blocked') return false;
      if (filter === 'verified' && !m.isVerified) return false;
      if (!q) return true;
      return (
        m.storeName.toLowerCase().includes(q) ||
        m.ownerName.toLowerCase().includes(q) ||
        m.phone.includes(q)
      );
    });
  }, [state.merchants, searchQuery, filter]);

  const clearSelectedLogo = () => {
    if (newLogoPreviewUrl && newLogoPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(newLogoPreviewUrl);
    }
    setNewLogoFile(null);
    setNewLogoPreviewUrl(null);
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
  };

  const handleOpenAddMerchantModal = () => {
    setAddError('');
    setRemoteAddDuplicateError('');
    setNewStoreName('');
    setNewOwnerName('');
    setNewPhone('');
    setNewAccessCode(generateUniqueMerchantAccessCode(state.merchants));
    setNewAddress('');
    setNewCoords(undefined);
    setNewStoreOptionId('restaurants');
    setNewBillingPlan('commission');
    clearSelectedLogo();
    setShowAddMerchant(true);
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAddError('يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setAddError('حجم شعار المتجر كبير جداً (الحد الأقصى 6 ميجابايت).');
      return;
    }
    if (newLogoPreviewUrl && newLogoPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(newLogoPreviewUrl);
    }
    setNewLogoFile(file);
    setNewLogoPreviewUrl(URL.createObjectURL(file));
    if (addError) setAddError('');
  };

  const handleCreateMerchant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addSubmitting) return;
    if (!newStoreName.trim() || !newOwnerName.trim() || !newPhone.trim()) {
      setAddError('يرجى ملء اسم المحل واسم صاحبه ورقم الهاتف');
      return;
    }

    const localDup = checkPhoneDuplicateInState(state, newPhone);
    if (localDup.isDuplicate) {
      setAddError(localDup.error ?? DUPLICATE_PHONE_ERROR_MESSAGE);
      return;
    }

    const codeCheck = validateAdminMerchantAccessCode(newAccessCode);
    if (!codeCheck.ok) {
      setAddError(codeCheck.error ?? 'يرجى إدخال رمز سري صالح للدخول');
      return;
    }

    const digits = normalizeDigits(newPhone);
    setAddSubmitting(true);
    try {
      if (/^07\d{9}$/.test(digits)) {
        const remoteDup = await checkPhoneDuplicateInSupabase(digits);
        if (remoteDup.isDuplicate) {
          const msg = remoteDup.error ?? DUPLICATE_PHONE_ERROR_MESSAGE;
          setRemoteAddDuplicateError(msg);
          setAddError(msg);
          return;
        }
      }

      let uploadedImageUrl = '';
      if (newLogoFile) {
        const uploadRes = await uploadMediaToSupabaseStorage(
          'stores',
          newLogoFile,
          `store-${digits || 'logo'}`
        );
        if (!uploadRes.ok) {
          setAddError(uploadRes.error);
          return;
        }
        uploadedImageUrl = uploadRes.publicUrl;
      }

      const res = await onAddMerchant({
        storeName: newStoreName.trim(),
        ownerName: newOwnerName.trim(),
        phone: newPhone.trim(),
        accessCode: codeCheck.normalizedCode,
        category: selectedStoreOption.category,
        storeType: selectedStoreOption.storeType,
        billingPlan: newBillingPlan,
        image: uploadedImageUrl,
        status: 'approved',
        address: newAddress.trim() || 'الشوملي',
        coords: newCoords,
      });

      if (!res.ok || !res.merchant) {
        setAddError(res.error ?? 'تعذر إضافة المتجر في قاعدة البيانات، تأكد من صحة البيانات');
        return;
      }

      clearSelectedLogo();
      setShowAddMerchant(false);
      setAddError('');
      setRemoteAddDuplicateError('');
      setCopiedCreatedCredentials(false);
      setCreatedCredentials({
        storeName: res.merchant.storeName,
        ownerName: res.merchant.ownerName,
        phone: res.merchant.phone,
        accessCode: getEffectiveMerchantAccessCode(res.merchant),
      });
    } finally {
      setAddSubmitting(false);
    }
  };

  const handleCopyCreatedCredentials = async () => {
    if (!createdCredentials) return;
    const message = buildMerchantCredentialsShareMessage(createdCredentials);
    const copied = await copyTextToClipboard(message);
    if (copied) {
      setCopiedCreatedCredentials(true);
      window.setTimeout(() => setCopiedCreatedCredentials(false), 2600);
    }
  };

  const filterOptions: Array<{ id: MerchantFilter; label: string; count: number }> = [
    { id: 'all', label: 'الكل', count: filterCounts.all },
    { id: 'approved', label: 'مفعّل', count: filterCounts.approved },
    { id: 'pending', label: 'بانتظار القبول', count: filterCounts.pending },
    { id: 'blocked', label: 'موقوف', count: filterCounts.blocked },
    { id: 'verified', label: 'الموثقة', count: filterCounts.verified },
  ];

  return (
    <section className="space-y-4">
      {/* Header + Search + Add CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-white">
            التجار والمتاجر ({state.merchants.length})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            إدارة المتاجر المسجلة والباقات المالية وصلاحيات التوثيق والحسابات
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم أو الهاتف..."
              aria-label="البحث عن متجر أو تاجر"
              className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#121722] border border-slate-800 focus:border-[#D4A243] focus:outline-none text-xs text-white placeholder:text-slate-500"
            />
          </div>

          <button
            type="button"
            data-testid="admin-add-merchant-btn"
            onClick={handleOpenAddMerchantModal}
            className="h-10 px-3.5 rounded-xl bg-[#D4A243] hover:bg-[#E4B859] text-black text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة متجر</span>
          </button>
        </div>
      </div>

      {/* Wrapped Filter Chips (flex-wrap gap-2, zero clipping) */}
      <div
        role="tablist"
        aria-label="تصفية المتاجر"
        data-testid="admin-merchants-filter-group"
        className="flex flex-wrap items-center gap-2"
      >
        {filterOptions.map((item) => {
          const isActive = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`admin-merchants-filter-${item.id}`}
              onClick={() => setFilter(item.id)}
              className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#D4A243] text-black'
                  : 'bg-[#121722] border border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono-num font-extrabold ${
                  isActive ? 'bg-black/15 text-black' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Compact Merchant Cards Grid */}
      {filteredMerchants.length === 0 ? (
        <div className="rounded-2xl bg-[#121722] border border-slate-800/90 p-10 text-center">
          <Store className="w-8 h-8 text-slate-500 mx-auto mb-2.5" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-300">لا توجد متاجر مطابقة لهذا الفلتر.</p>
        </div>
      ) : (
        <div
          data-testid="admin-merchants-grid"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"
        >
          {filteredMerchants.map((merchant) => {
            const billingSummary = getMerchantBillingSummary(merchant);
            const statusBadge =
              merchant.status === 'approved'
                ? {
                    label: 'مفعّل',
                    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                  }
                : merchant.status === 'pending'
                  ? {
                      label: 'بانتظار القبول',
                      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
                    }
                  : merchant.status === 'rejected'
                    ? {
                        label: 'مرفوض',
                        cls: 'bg-red-500/15 text-red-300 border-red-500/30',
                      }
                    : {
                        label: 'موقوف',
                        cls: 'bg-red-500/15 text-red-300 border-red-500/30',
                      };

            const isSubscriptionExpired = billingSummary.subscriptionStatus === 'expired';
            const planLabel = billingSummary.isSubscriptionActive
              ? `اشتراك سارٍ (${billingSummary.daysRemaining} يوم)`
              : isSubscriptionExpired
                ? 'اشتراك منتهي'
                : `عمولة ${billingSummary.effectiveCommissionPercent}%`;

            const planCls = billingSummary.isSubscriptionActive
              ? 'text-emerald-300'
              : isSubscriptionExpired
                ? 'text-red-300'
                : 'text-sky-300';

            return (
              <article
                key={merchant.id}
                data-testid={`admin-merchant-card-${merchant.id}`}
                className="rounded-2xl bg-[#121722] border border-slate-800/90 hover:border-slate-700 transition-colors p-3.5 flex flex-col gap-3"
              >
                {/* Row 1: Logo + Store Name + Verified + Owner/Phone + Status */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {merchant.image ? (
                      <img
                        src={merchant.image}
                        alt={merchant.storeName}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-800 shrink-0 bg-slate-900"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-slate-800/90 border border-slate-700/80 flex items-center justify-center text-[#F5D076] shrink-0">
                        <Store className="w-5 h-5" aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-extrabold text-white truncate">
                          {merchant.storeName}
                        </h3>
                        {merchant.isVerified && (
                          <BadgeCheck
                            className="w-4 h-4 text-sky-400 shrink-0"
                            aria-label="متجر موثق"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {merchant.ownerName} ·{' '}
                        <span className="font-mono-num" dir="ltr">
                          {merchant.phone}
                        </span>
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold whitespace-nowrap shrink-0 ${statusBadge.cls}`}
                  >
                    {statusBadge.label}
                  </span>
                </div>

                {/* Row 2: Plan & Balance Compact Strip */}
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#0B0E14] border border-slate-800/80 px-3 py-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold text-slate-500">الباقة الحالية</span>
                    <span className={`block text-xs font-extrabold truncate mt-0.5 ${planCls}`}>
                      {planLabel}
                    </span>
                  </div>
                  <div className="min-w-0 text-left">
                    <span className="block text-[10px] font-bold text-slate-500">الرصيد</span>
                    <span className="block text-xs font-extrabold font-mono-num text-[#F5D076] truncate mt-0.5">
                      {formatIQD(merchant.walletBalance)}
                    </span>
                  </div>
                </div>

                {/* Row 3: Single Sleek Control Trigger */}
                <button
                  type="button"
                  data-testid={`admin-manage-merchant-btn-${merchant.id}`}
                  aria-label={`إدارة المتجر ${merchant.storeName}`}
                  onClick={() => setManagingMerchantId(merchant.id)}
                  className="w-full h-9 px-3 rounded-xl bg-slate-800/85 hover:bg-slate-800 border border-slate-700/80 hover:border-[#D4A243]/60 text-slate-100 text-xs font-extrabold flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                    <span>إدارة المتجر</span>
                  </span>
                  <ChevronLeft className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Single Consolidated Merchant Management Modal */}
      {managingMerchant && (
        <AdminMerchantManageModal
          merchant={managingMerchant}
          allMerchants={state.merchants}
          categoryLabel={
            managingMerchant.storeType ||
            categoryLabelMap.get(managingMerchant.category) ||
            'متجر'
          }
          onClose={() => setManagingMerchantId(null)}
          onUpdateMerchantStatus={onUpdateMerchantStatus}
          onToggleMerchantVerified={onToggleMerchantVerified}
          onUpdateMerchantCommission={onUpdateMerchantCommission}
          onSaveMerchantBillingConfig={onSaveMerchantBillingConfig}
          onActivateMerchantSubscription={onActivateMerchantSubscription}
          onUpdateMerchantSettlementCycle={onUpdateMerchantSettlementCycle}
          onUpdateMerchantAccessCode={onUpdateMerchantAccessCode}
          onRequestDelete={(id) => setDeletingMerchantId(id)}
        />
      )}

      {/* Add Merchant Modal */}
      {showAddMerchant && (
        <FullScreenModal
          onClose={() => setShowAddMerchant(false)}
          ariaLabelledBy="add-merchant-title"
          testId="admin-add-merchant-modal"
          maxWidthClass="sm:max-w-lg"
          surface="dark"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 bg-[#121722] flex items-center justify-between">
                <h3
                  id="add-merchant-title"
                  className="text-sm sm:text-base font-extrabold text-white"
                >
                  إضافة متجر جديد في الشوملي
                </h3>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق نافذة إضافة المتجر"
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <form
                onSubmit={handleCreateMerchant}
                className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#121722]"
              >
                {/* Store Name */}
                <div>
                  <label
                    htmlFor="admin-add-store-name"
                    className="block text-xs font-bold text-slate-300 mb-1.5"
                  >
                    اسم المتجر / المحل *
                  </label>
                  <input
                    id="admin-add-store-name"
                    data-testid="admin-add-store-name"
                    type="text"
                    required
                    value={newStoreName}
                    onChange={(e) => setNewStoreName(e.target.value)}
                    placeholder="مثال: مطعم ومشويات الشوملي"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                {/* Owner Name & Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="admin-add-owner-name"
                      className="block text-xs font-bold text-slate-300 mb-1.5"
                    >
                      اسم المالك *
                    </label>
                    <input
                      id="admin-add-owner-name"
                      data-testid="admin-add-owner-name"
                      type="text"
                      required
                      value={newOwnerName}
                      onChange={(e) => setNewOwnerName(e.target.value)}
                      placeholder="الاسم الثلاثي"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-add-phone"
                      className="block text-xs font-bold text-slate-300 mb-1.5"
                    >
                      رقم الهاتف *
                    </label>
                    <input
                      id="admin-add-phone"
                      data-testid="admin-add-phone"
                      type="tel"
                      dir="ltr"
                      required
                      value={newPhone}
                      onChange={(e) => {
                        setNewPhone(e.target.value);
                        if (addError) setAddError('');
                      }}
                      placeholder="07701234567"
                      className={`w-full h-11 px-3.5 rounded-xl bg-[#0B0E14] border focus:outline-none text-sm text-white font-mono-num text-left placeholder:text-slate-500 ${
                        effectiveAddPhoneDuplicateError
                          ? 'border-red-500 focus:border-red-500'
                          : 'border-slate-700 focus:border-[#D4A243]'
                      }`}
                    />
                    {effectiveAddPhoneDuplicateError && (
                      <p
                        role="alert"
                        data-testid="admin-add-merchant-phone-duplicate-error"
                        className="mt-1.5 flex items-start gap-1.5 text-[11px] font-bold text-red-400 leading-relaxed"
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{effectiveAddPhoneDuplicateError}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Secret Access Code */}
                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="admin-add-access-code"
                      className="text-xs font-extrabold text-[#F5D076] inline-flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>الرمز السري لدخول التاجر *</span>
                    </label>
                    <span className="text-[10px] text-slate-400">6 خانات فأكثر</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      id="admin-add-access-code"
                      data-testid="admin-add-merchant-code-input"
                      type="text"
                      dir="ltr"
                      required
                      maxLength={16}
                      value={newAccessCode}
                      onChange={(e) => {
                        setNewAccessCode(normalizeAccessCode(e.target.value));
                        if (addError) setAddError('');
                      }}
                      placeholder="مثال: SHM-7492"
                      className="flex-1 h-10 px-3 rounded-xl bg-[#121722] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-sm text-white font-mono-num font-bold tracking-widest text-left uppercase"
                    />
                    <button
                      type="button"
                      data-testid="admin-generate-merchant-code-btn"
                      onClick={() => {
                        setNewAccessCode(generateUniqueMerchantAccessCode(state.merchants));
                        if (addError) setAddError('');
                      }}
                      className="h-10 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                      <span>توليد</span>
                    </button>
                  </div>
                </div>

                {/* Category Picker (all 9 categories + مخبز + مكتبة) */}
                <div>
                  <label
                    htmlFor="admin-add-category"
                    className="block text-xs font-bold text-slate-300 mb-1.5"
                  >
                    القسم / نوع النشاط *
                  </label>
                  <select
                    id="admin-add-category"
                    data-testid="admin-add-category-select"
                    value={newStoreOptionId}
                    onChange={(e) => setNewStoreOptionId(e.target.value as StorePickerOptionId)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-sm text-white cursor-pointer"
                  >
                    {STORE_PICKER_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Billing Plan Selector (automatically reflects exact 20k/2%, 25k/4%, 30k/6% tiers) */}
                <MerchantBillingPlanSelector
                  value={newBillingPlan}
                  onChange={setNewBillingPlan}
                  category={selectedStoreOption.category}
                  storeType={selectedStoreOption.storeType}
                  surface="dark"
                  testIdPrefix="admin-add-merchant-billing-plan"
                />

                {/* Optional Store Logo Upload from Device (No Preset Images) */}
                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-300">
                      شعار المتجر (اختياري)
                    </span>
                    {newLogoPreviewUrl && (
                      <button
                        type="button"
                        data-testid="admin-add-merchant-logo-clear-btn"
                        onClick={clearSelectedLogo}
                        className="text-[11px] font-bold text-red-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>إزالة</span>
                      </button>
                    )}
                  </div>

                  <input
                    ref={logoInputRef}
                    id="admin-add-merchant-logo-input"
                    data-testid="admin-add-merchant-logo-input"
                    type="file"
                    accept="image/*"
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />

                  <div className="flex items-center gap-3">
                    {newLogoPreviewUrl ? (
                      <img
                        src={newLogoPreviewUrl}
                        alt="معاينة شعار المتجر"
                        data-testid="admin-add-merchant-logo-preview"
                        className="w-14 h-14 rounded-xl object-cover border border-slate-700 shrink-0 bg-slate-900"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-[#121722] border border-dashed border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                        <Store className="w-6 h-6" aria-hidden="true" />
                      </div>
                    )}

                    <button
                      type="button"
                      data-testid="admin-add-merchant-logo-upload-btn"
                      onClick={() => logoInputRef.current?.click()}
                      className="flex-1 h-11 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <ImagePlus className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
                      <span>
                        {newLogoFile
                          ? 'تغيير شعار المتجر'
                          : 'رفع شعار المتجر من جهازك (اختياري)'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Address + Shomali Mini-Map Location Picker */}
                <div className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="admin-add-address"
                      className="block text-xs font-bold text-slate-300 mb-1.5"
                    >
                      العنوان / أقرب نقطة دالة في الشوملي
                    </label>
                    <input
                      id="admin-add-address"
                      data-testid="admin-add-address"
                      type="text"
                      value={newAddress}
                      onChange={(e) => setNewAddress(e.target.value)}
                      placeholder="مثال: الشوملي — الشارع العام قرب الجامع"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </div>

                  <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-200 inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                        <span>تحديد موقع المتجر على خريطة الشوملي</span>
                      </span>
                      {newCoords && (
                        <span
                          dir="ltr"
                          className="text-[10px] font-mono-num text-emerald-400 font-bold"
                        >
                          {newCoords.lat.toFixed(4)}, {newCoords.lng.toFixed(4)}
                        </span>
                      )}
                    </div>

                    <ShomaliLocationPickerMap
                      value={newCoords}
                      onChange={(coords, resolved) => {
                        setNewCoords(coords);
                        if (!newAddress.trim() && resolved?.formattedAddress) {
                          setNewAddress(resolved.formattedAddress);
                        }
                      }}
                      pinLabel="موقع المتجر"
                      gpsButtonLabel="تحديد موقع المتجر (GPS)"
                      helperText="انقر على الخريطة أو اسحب الدبوس لتثبيت موقع المتجر بدقة."
                      heightClass="h-44"
                      testIdPrefix="admin-add-merchant-map"
                    />
                  </div>
                </div>

                {addError && (
                  <p role="alert" className="text-xs font-bold text-red-400">
                    {addError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    disabled={addSubmitting}
                    onClick={requestClose}
                    className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(effectiveAddPhoneDuplicateError) || addSubmitting}
                    data-testid="admin-submit-new-merchant-btn"
                    className="h-10 px-5 rounded-xl bg-[#D4A243] hover:bg-[#E4B859] disabled:opacity-50 disabled:cursor-not-allowed text-black text-xs font-extrabold cursor-pointer"
                  >
                    {addSubmitting ? 'جاري حفظ المتجر...' : 'حفظ وتفعيل المتجر'}
                  </button>
                </div>
              </form>
            </>
          )}
        </FullScreenModal>
      )}

      {/* Post-Creation Credentials Confirmation Modal */}
      {createdCredentials && (
        <FullScreenModal
          onClose={() => setCreatedCredentials(null)}
          ariaLabelledBy="merchant-created-credentials-title"
          testId="admin-merchant-created-card"
          maxWidthClass="sm:max-w-md"
          surface="dark"
        >
          {({ requestClose }) => {
            const whatsappUrl = buildMerchantWhatsAppCredentialsUrl(createdCredentials);
            return (
              <>
                <div className="sticky top-0 z-20 shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 bg-[#121722] flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className="w-5 h-5 text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <h3
                      id="merchant-created-credentials-title"
                      className="text-sm sm:text-base font-extrabold text-white truncate"
                    >
                      تم إنشاء المتجر وتفعيله بنجاح
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={requestClose}
                    aria-label="إغلاق بطاقة بيانات الدخول"
                    className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#121722]">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    سلّم بيانات الدخول التالية إلى صاحب المتجر ليتمكن من الدخول إلى لوحة التاجر فوراً:
                  </p>

                  <div className="rounded-2xl bg-[#0B0E14] border border-slate-800 p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-bold">المتجر:</span>
                      <span className="text-white font-extrabold">
                        {createdCredentials.storeName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-bold">رقم الهاتف:</span>
                      <span className="text-white font-mono-num font-bold" dir="ltr">
                        {createdCredentials.phone}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                      <span className="text-slate-400 font-bold">الرمز السري للدخول:</span>
                      <span
                        data-testid="admin-created-merchant-code-value"
                        dir="ltr"
                        className="font-mono-num font-extrabold text-base tracking-widest text-[#F5D076]"
                      >
                        {createdCredentials.accessCode}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      data-testid="admin-copy-created-credentials-btn"
                      onClick={() => void handleCopyCreatedCredentials()}
                      className="h-10 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedCreatedCredentials ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                          <span className="text-emerald-300">تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 text-[#F5D076]" aria-hidden="true" />
                          <span>نسخ بيانات الدخول</span>
                        </>
                      )}
                    </button>

                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="admin-whatsapp-created-credentials-btn"
                      className="h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>إرسال عبر واتساب</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={requestClose}
                    className="w-full h-10 rounded-xl bg-[#D4A243] hover:bg-[#E4B859] text-black text-xs font-extrabold cursor-pointer"
                  >
                    تم
                  </button>
                </div>
              </>
            );
          }}
        </FullScreenModal>
      )}

      {/* Delete Merchant Safety Confirmation Modal */}
      {deletingMerchantImpact && (
        <AccountDeleteConfirmModal
          target={{ type: 'merchant', impact: deletingMerchantImpact }}
          onCancel={() => setDeletingMerchantId(null)}
          onConfirm={() => {
            const targetId = deletingMerchantImpact.merchant.id;
            setDeletingMerchantId(null);
            onDeleteMerchant(targetId);
          }}
        />
      )}
    </section>
  );
}
