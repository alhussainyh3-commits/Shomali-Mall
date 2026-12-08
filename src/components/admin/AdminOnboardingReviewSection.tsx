import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bike,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Expand,
  MapPin,
  Phone,
  Search,
  Store,
  User,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppState, Courier, Merchant, PushNotificationEntry } from '../../types/marketplace';
import { CATEGORIES } from '../../data/seedData';
import {
  REJECTION_REASON_PRESETS_COURIER,
  REJECTION_REASON_PRESETS_MERCHANT,
  buildPendingApplicationsList,
  countPendingOnboardingApplications,
  formatOnboardingSubmittedTime,
  type OnboardingApplicantRole,
  type OnboardingFilterRole,
} from '../../utils/onboardingReview';
import { SETTLEMENT_CYCLE_SHORT_LABELS, normalizeSettlementCycle } from '../../utils/settlement';
import { formatIQD } from '../../utils/marketplace';
import { getMerchantBillingSummary } from '../../utils/merchantBillingPlan';
import { ResilientImage } from '../ResilientImage';
import { FullScreenModal } from '../FullScreenModal';
import { AutoApproveMerchantsToggleCard } from './AutoApproveMerchantsToggleCard';

interface AdminOnboardingReviewSectionProps {
  state: AppState;
  adminNotifications?: PushNotificationEntry[];
  onToggleAutoApproveMerchants: (nextEnabled: boolean) => void;
  onApproveMerchant: (merchantId: string) => void | Promise<void>;
  onRejectMerchant: (
    merchantId: string,
    reason: string
  ) => { ok: boolean; error?: string } | Promise<{ ok: boolean; error?: string }>;
  onApproveCourier: (courierId: string) => void | Promise<void>;
  onRejectCourier: (
    courierId: string,
    reason: string
  ) => { ok: boolean; error?: string } | Promise<{ ok: boolean; error?: string }>;
}

interface LightboxMediaItem {
  label: string;
  url: string;
}

interface LightboxState {
  ownerTitle: string;
  items: LightboxMediaItem[];
  index: number;
}

interface RejectTargetState {
  role: OnboardingApplicantRole;
  accountId: string;
  displayName: string;
  subLabel: string;
}

export function AdminOnboardingReviewSection({
  state,
  adminNotifications = [],
  onToggleAutoApproveMerchants,
  onApproveMerchant,
  onRejectMerchant,
  onApproveCourier,
  onRejectCourier,
}: AdminOnboardingReviewSectionProps) {
  const [roleFilter, setRoleFilter] = useState<OnboardingFilterRole>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<RejectTargetState | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');

  const categoryLabelMap = useMemo(
    () => new Map(CATEGORIES.map((c) => [c.id, c.label])),
    []
  );

  const counts = useMemo(() => countPendingOnboardingApplications(state), [state]);
  const pendingApplications = useMemo(
    () => buildPendingApplicationsList(state, roleFilter, searchQuery),
    [state, roleFilter, searchQuery]
  );

  useEffect(() => {
    setIsZoomed(false);
  }, [lightbox?.index, lightbox?.ownerTitle]);

  const openMerchantMediaLightbox = (merchant: Merchant, startIndex: number = 0) => {
    const rawUrls = [merchant.image, ...(merchant.storePhotos ?? [])].filter(
      (u): u is string => typeof u === 'string' && u.trim().length > 0
    );
    const uniqueUrls = Array.from(new Set(rawUrls));
    if (uniqueUrls.length === 0) return;
    setLightbox({
      ownerTitle: merchant.storeName,
      items: uniqueUrls.map((url, idx) => ({
        label: idx === 0 ? 'صورة / شعار المتجر' : `صورة مرفقة ${idx + 1}`,
        url,
      })),
      index: Math.max(0, Math.min(startIndex, uniqueUrls.length - 1)),
    });
  };

  const openCourierDocsLightbox = (courier: Courier, startIndex: number) => {
    const docs: LightboxMediaItem[] = [
      { label: 'البطاقة الوطنية — الوجه الأمامي', url: courier.nationalIdFrontImage ?? '' },
      { label: 'البطاقة الوطنية — الوجه الخلفي', url: courier.nationalIdBackImage ?? '' },
      { label: 'بطاقة السكن — الوجه الأمامي', url: courier.residenceCardImage ?? '' },
      { label: 'بطاقة السكن — الوجه الخلفي', url: courier.residenceCardBackImage ?? '' },
    ].filter((d) => d.url.trim().length > 0);
    if (docs.length === 0) return;
    setLightbox({
      ownerTitle: `مستمسكات المندوب: ${courier.name}`,
      items: docs,
      index: Math.max(0, Math.min(startIndex, docs.length - 1)),
    });
  };

  const openRejectModal = (target: RejectTargetState) => {
    setRejectTarget(target);
    setRejectReason('');
    setRejectError('');
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const clean = rejectReason.trim();
    if (clean.length < 3) {
      setRejectError('يرجى كتابة سبب واضح للرفض لإبلاغ المتقدم به.');
      return;
    }

    const res =
      rejectTarget.role === 'merchant'
        ? await onRejectMerchant(rejectTarget.accountId, clean)
        : await onRejectCourier(rejectTarget.accountId, clean);

    if (!res.ok) {
      setRejectError(res.error ?? 'تعذر رفض الطلب، حاول مرة أخرى.');
      return;
    }

    setRejectTarget(null);
    setRejectReason('');
    setRejectError('');
  };

  const activeLightboxItem = lightbox ? lightbox.items[lightbox.index] : null;
  const presets =
    rejectTarget?.role === 'courier'
      ? REJECTION_REASON_PRESETS_COURIER
      : REJECTION_REASON_PRESETS_MERCHANT;

  const autoApprovedLogEntries = useMemo(
    () =>
      adminNotifications
        .filter(
          (n) =>
            n.statusLabel === 'قبول تلقائي' ||
            n.title.includes('بالقبول التلقائي') ||
            n.message.includes('بالقبول التلقائي')
        )
        .slice(0, 5),
    [adminNotifications]
  );

  return (
    <section
      aria-labelledby="admin-approvals-heading"
      data-testid="admin-section-approvals"
      className="space-y-5"
    >
      {/* Auto-Approve Merchants Toggle Switch */}
      <AutoApproveMerchantsToggleCard
        enabled={Boolean(state.settings.autoApproveMerchants)}
        onToggle={onToggleAutoApproveMerchants}
        testIdPrefix="approvals-auto-approve-merchants"
      />

      {/* Recent Auto-Approved Stores Log (visible whenever auto-approved joins exist) */}
      {autoApprovedLogEntries.length > 0 && (
        <div
          data-testid="approvals-auto-approved-log"
          className="rounded-2xl bg-[#121722] border border-emerald-800/50 p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>سجل المتاجر المنضمة بالقبول التلقائي</span>
            </h3>
            <span className="text-[11px] font-bold text-slate-400 font-mono-num">
              {autoApprovedLogEntries.length}
            </span>
          </div>
          <div className="divide-y divide-slate-800/80">
            {autoApprovedLogEntries.map((entry) => (
              <div
                key={entry.id}
                className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold text-white truncate">{entry.title}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    {entry.message}
                  </p>
                </div>
                <span className="text-[11px] text-emerald-300 bg-emerald-950/60 border border-emerald-700/50 px-2 py-0.5 rounded-md font-bold shrink-0">
                  {formatOnboardingSubmittedTime(entry.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Header & Filter Toolbar */}
      <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2
                id="admin-approvals-heading"
                className="text-base sm:text-lg font-extrabold text-white"
              >
                طلبات بانتظار الموافقة
              </h2>
              {counts.total > 0 && (
                <span
                  data-testid="approvals-header-count"
                  className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-lg bg-red-600 text-white text-xs font-extrabold font-mono-num"
                >
                  {counts.total}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              مراجعة طلبات تسجيل التجار والمناديب الجديدة مرتّبة من الأحدث إلى الأقدم، مع معاينة المستمسكات والتفعيل الفوري.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <label htmlFor="admin-approvals-search" className="sr-only">
              ابحث في طلبات الانضمام
            </label>
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="admin-approvals-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم أو المتجر أو الهاتف..."
              className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        <div
          role="group"
          aria-label="تصفية طلبات الانضمام حسب الفئة"
          data-testid="approvals-filter-group"
          className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full"
        >
          {[
            { id: 'all' as const, label: 'الكل', count: counts.total },
            { id: 'merchant' as const, label: 'طلبات التجار', count: counts.merchants },
            { id: 'courier' as const, label: 'طلبات المناديب', count: counts.couriers },
          ].map((tab) => {
            const active = roleFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`approvals-filter-${tab.id}`}
                aria-pressed={active}
                onClick={() => setRoleFilter(tab.id)}
                className={`min-h-[38px] sm:min-h-[40px] w-full min-w-0 px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#D4A243] text-black shadow-sm'
                    : 'bg-[#0B0E14] text-slate-300 border border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                <span
                  className={`font-mono-num text-[10px] sm:text-[11px] font-extrabold shrink-0 ${
                    active ? 'text-black/80' : tab.count > 0 ? 'text-red-400' : 'text-slate-500'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Applications Feed (Newest First) */}
      {pendingApplications.length === 0 ? (
        <div
          data-testid="approvals-empty-state"
          className="rounded-2xl bg-[#121722] border border-slate-800 p-12 text-center space-y-3"
        >
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-sm sm:text-base font-extrabold text-white">
            {searchQuery.trim()
              ? 'لا توجد طلبات مطابقة للبحث الحالي'
              : 'تمت مراجعة جميع طلبات الانضمام'}
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {searchQuery.trim()
              ? 'جرّب البحث باسم مختلف أو إزالة نص التصفية لعرض جميع الطلبات المعلقة.'
              : 'ستظهر أي طلبات تسجيل جديدة للتجار أو المناديب هنا فور إرسالها تلقائياً.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {pendingApplications.map((item) => {
            if (item.kind === 'merchant') {
              const m = item.merchant;
              const categoryLabel = categoryLabelMap.get(m.category) ?? m.category;
              const attachedPhotos = Array.from(
                new Set([m.image, ...(m.storePhotos ?? [])].filter(Boolean))
              );
              const cycle = normalizeSettlementCycle(m.settlementCycle);
              const billingSummary = getMerchantBillingSummary(m);

              return (
                <article
                  key={`merchant-${m.id}`}
                  data-testid={`pending-merchant-card-${m.id}`}
                  className="rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden"
                >
                  <div className="p-4 sm:p-5 space-y-4">
                    {/* Card Header */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => openMerchantMediaLightbox(m, 0)}
                          aria-label={`معاينة صورة متجر ${m.storeName}`}
                          className="relative group w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-slate-700 bg-[#0B0E14] shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4A243]"
                        >
                          <ResilientImage
                            src={m.image}
                            alt={m.storeName}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                          <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <Expand className="w-4 h-4" aria-hidden="true" />
                          </span>
                        </button>

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-amber-400 font-bold">
                            <Store className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>طلب تسجيل تاجر جديد</span>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
                              <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{formatOnboardingSubmittedTime(item.submittedAt)}</span>
                            </span>
                          </div>

                          <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
                            {m.storeName}
                          </h3>

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-300">
                            <span>القسم: {categoryLabel}</span>
                            {m.storeType && (
                              <>
                                <span className="text-slate-600" aria-hidden="true">·</span>
                                <span>النشاط: {m.storeType}</span>
                              </>
                            )}
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span>التصفية: {SETTLEMENT_CYCLE_SHORT_LABELS[cycle]}</span>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-[#F5D076] font-bold">
                              الباقة: {billingSummary.shortLabel}
                              {billingSummary.plan === 'subscription'
                                ? ` (${formatIQD(billingSummary.tier.monthlyFeeIqd)}/شهرياً)`
                                : ''}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Quick Decision Actions */}
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-testid={`approve-merchant-btn-${m.id}`}
                          onClick={() => onApproveMerchant(m.id)}
                          className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>قبول وتفعيل</span>
                        </button>

                        <button
                          type="button"
                          data-testid={`reject-merchant-btn-${m.id}`}
                          onClick={() =>
                            openRejectModal({
                              role: 'merchant',
                              accountId: m.id,
                              displayName: m.storeName,
                              subLabel: `${m.ownerName} · ${m.phone}`,
                            })
                          }
                          className="h-10 px-3.5 rounded-xl bg-red-600/15 hover:bg-red-600/30 border border-red-500/40 text-red-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>رفض الطلب</span>
                        </button>
                      </div>
                    </div>

                    {/* Structured Info Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800/80 text-xs">
                      <div className="space-y-0.5">
                        <span className="text-slate-400 flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                          <span>اسم التاجر / صاحب المحل</span>
                        </span>
                        <p className="font-bold text-white">{m.ownerName}</p>
                      </div>

                      <div className="space-y-0.5">
                        <span className="text-slate-400 flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                          <span>رقم الهاتف</span>
                        </span>
                        <p className="font-mono-num font-bold text-[#F5D076]">{m.phone}</p>
                      </div>

                      <div className="space-y-0.5">
                        <span className="text-slate-400 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                          <span>العنوان</span>
                        </span>
                        <p className="font-semibold text-slate-200">{m.address}</p>
                      </div>
                    </div>

                    {m.bio && (
                      <p className="text-xs text-slate-300 bg-[#0B0E14] border border-slate-800/90 rounded-xl px-3.5 py-2.5 leading-relaxed">
                        <span className="text-slate-400 font-bold ml-1.5">نبذة المتجر:</span>
                        {m.bio}
                      </p>
                    )}

                    {/* Attached Merchant Photos Strip */}
                    {attachedPhotos.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-bold text-slate-400">
                          الصور المرفقة ({attachedPhotos.length}) — اضغط على أي صورة للتكبير
                        </p>
                        <div className="flex flex-wrap items-center gap-2.5">
                          {attachedPhotos.map((photoUrl, idx) => (
                            <button
                              key={`${m.id}-photo-${idx}`}
                              type="button"
                              data-testid={`merchant-photo-thumb-${m.id}-${idx}`}
                              onClick={() => openMerchantMediaLightbox(m, idx)}
                              aria-label={`تكبير صورة ${idx + 1} لمتجر ${m.storeName}`}
                              className="relative group w-28 h-20 rounded-xl overflow-hidden border border-slate-700 hover:border-[#D4A243] bg-[#0B0E14] cursor-pointer transition-colors"
                            >
                              <ResilientImage
                                src={photoUrl}
                                alt={`${m.storeName} - صورة ${idx + 1}`}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              />
                              <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                <ZoomIn className="w-4 h-4" aria-hidden="true" />
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            }

            // Courier Application Card
            const c = item.courier;
            const courierDocs = [
              { label: 'وجه الهوية الوطنية', url: c.nationalIdFrontImage },
              { label: 'ظهر الهوية الوطنية', url: c.nationalIdBackImage },
              { label: 'وجه بطاقة السكن', url: c.residenceCardImage },
              { label: 'ظهر بطاقة السكن', url: c.residenceCardBackImage },
            ];
            const availableDocsCount = courierDocs.filter((d) => Boolean(d.url)).length;

            return (
              <article
                key={`courier-${c.id}`}
                data-testid={`pending-courier-card-${c.id}`}
                className="rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden"
              >
                <div className="p-4 sm:p-5 space-y-4">
                  {/* Card Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#0B0E14] border border-slate-700 overflow-hidden shrink-0">
                        <ResilientImage
                          src={c.image}
                          alt={c.name}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-sky-400 font-bold">
                          <Bike className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>طلب تسجيل مندوب توصيل</span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
                            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{formatOnboardingSubmittedTime(item.submittedAt)}</span>
                          </span>
                        </div>

                        <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
                          {c.name}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-300">
                          <span className="font-mono-num text-[#F5D076] font-bold">{c.phone}</span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span>
                            المركبة: {c.vehicleInfo || 'غير محددة'}
                            {c.plateNumber ? ` (${c.plateNumber})` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quick Decision Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid={`approve-courier-btn-${c.id}`}
                        onClick={() => onApproveCourier(c.id)}
                        className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>قبول وتفعيل</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`reject-courier-btn-${c.id}`}
                        onClick={() =>
                          openRejectModal({
                            role: 'courier',
                            accountId: c.id,
                            displayName: c.name,
                            subLabel: `${c.vehicleInfo || 'مندوب توصيل'} · ${c.phone}`,
                          })
                        }
                        className="h-10 px-3.5 rounded-xl bg-red-600/15 hover:bg-red-600/30 border border-red-500/40 text-red-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>رفض الطلب</span>
                      </button>
                    </div>
                  </div>

                  {/* Structured Info Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800/80 text-xs">
                    <div className="space-y-0.5">
                      <span className="text-slate-400">نوع المركبة واللوحة</span>
                      <p className="font-bold text-white">
                        {c.vehicleInfo || 'غير محدد'}
                        {c.plateNumber ? ` — ${c.plateNumber}` : ''}
                      </p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-slate-400">عنوان السكن</span>
                      <p className="font-semibold text-slate-200">
                        {c.residenceAddress || c.zone || 'الشوملي'}
                      </p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-slate-400">المستمسكات المرفقة</span>
                      <p className="font-mono-num font-bold text-emerald-400">
                        {availableDocsCount} / 4 مستمسكات رسمية
                      </p>
                    </div>
                  </div>

                  {/* Attached KYC Documents Grid with Click-to-Zoom */}
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-bold text-slate-400">
                      صور المستمسكات الرسمية — اضغط على أي صورة للتكبير والمعاينة بوضوح
                    </p>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {courierDocs.map((doc, idx) => {
                        const validIdx = courierDocs
                          .slice(0, idx)
                          .filter((d) => Boolean(d.url)).length;
                        return (
                          <div
                            key={`${c.id}-doc-${doc.label}`}
                            className="rounded-xl bg-[#0B0E14] border border-slate-800 overflow-hidden"
                          >
                            {doc.url ? (
                              <button
                                type="button"
                                data-testid={`courier-doc-thumb-${c.id}-${idx}`}
                                onClick={() => openCourierDocsLightbox(c, validIdx)}
                                aria-label={`تكبير ${doc.label} للمندوب ${c.name}`}
                                className="w-full text-right group cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4A243]"
                              >
                                <div className="relative aspect-[16/10] bg-slate-900 overflow-hidden">
                                  <img
                                    src={doc.url}
                                    alt={`${doc.label} — ${c.name}`}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  />
                                  <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white text-[11px] font-bold">
                                    <ZoomIn className="w-4 h-4" aria-hidden="true" />
                                    <span>تكبير</span>
                                  </span>
                                </div>
                                <div className="px-2.5 py-2 flex items-center justify-between gap-1 text-[11px] font-bold text-slate-300 group-hover:text-[#F5D076] transition-colors">
                                  <span className="truncate">{doc.label}</span>
                                  <Expand className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
                                </div>
                              </button>
                            ) : (
                              <div className="p-3 text-center space-y-1">
                                <div className="aspect-[16/10] rounded-lg border border-dashed border-slate-800 flex items-center justify-center text-[11px] text-slate-500">
                                  غير مرفقة
                                </div>
                                <p className="text-[11px] text-slate-500 truncate">{doc.label}</p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Document / Store Photo Lightbox Modal */}
      {lightbox && activeLightboxItem && (
        <FullScreenModal
          onClose={() => setLightbox(null)}
          ariaLabel={lightbox.ownerTitle}
          maxWidthClass="sm:max-w-4xl"
          surface="dark"
          testId="admin-doc-lightbox-modal"
        >
          {({ requestClose }) => (
            <>
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-[#0F141F] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-white truncate">
                    {lightbox.ownerTitle}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                    <span>{activeLightboxItem.label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-[#F5D076]">
                      {lightbox.index + 1} / {lightbox.items.length}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsZoomed((z) => !z)}
                    aria-label={isZoomed ? 'تصغير الصورة' : 'تكبير الصورة'}
                    className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isZoomed ? (
                      <>
                        <ZoomOut className="w-4 h-4" aria-hidden="true" />
                        <span>تصغير</span>
                      </>
                    ) : (
                      <>
                        <ZoomIn className="w-4 h-4" aria-hidden="true" />
                        <span>تكبير</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={requestClose}
                    aria-label="إغلاق المعاينة"
                    className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="p-4 sm:p-6 bg-[#0B0E14] space-y-4 overflow-y-auto">
            <div className="relative rounded-2xl bg-[#111520] border border-slate-800 overflow-auto max-h-[65vh] flex items-center justify-center p-3">
              <img
                src={activeLightboxItem.url}
                alt={activeLightboxItem.label}
                referrerPolicy="no-referrer"
                className={`rounded-xl object-contain transition-transform duration-200 ${
                  isZoomed ? 'scale-150 origin-center cursor-zoom-out' : 'max-h-[58vh] w-auto cursor-zoom-in'
                }`}
                onClick={() => setIsZoomed((z) => !z)}
              />
            </div>

            {lightbox.items.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index - 1 + prev.items.length) % prev.items.length,
                          }
                        : null
                    )
                  }
                  className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  <span>السابق</span>
                </button>

                <div className="flex flex-wrap items-center justify-center gap-1.5 flex-1 min-w-[200px]">
                  {lightbox.items.map((img, i) => (
                    <button
                      key={`${img.label}-${i}`}
                      type="button"
                      onClick={() =>
                        setLightbox((prev) => (prev ? { ...prev, index: i } : null))
                      }
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        i === lightbox.index
                          ? 'bg-[#D4A243] text-black'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {img.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index + 1) % prev.items.length,
                          }
                        : null
                    )
                  }
                  className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
              </div>
            </>
          )}
        </FullScreenModal>
      )}

      {/* Rejection Reason Modal */}
      {rejectTarget && (
        <FullScreenModal
          onClose={() => setRejectTarget(null)}
          ariaLabel="رفض طلب الانضمام"
          maxWidthClass="sm:max-w-lg"
          surface="dark"
          testId="admin-reject-application-modal"
        >
          {({ requestClose }) => (
            <>
              <div className="px-5 py-4 border-b border-slate-800 bg-[#121722] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0">
                    <XCircle className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-white truncate">
                      رفض طلب الانضمام
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      {rejectTarget.displayName} · {rejectTarget.subLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق نافذة الرفض"
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <form onSubmit={handleConfirmReject} className="p-5 bg-[#121722] space-y-4 overflow-y-auto">
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-300">
                اختر سبباً سريعاً أو اكتب سبباً مخصصاً:
              </span>
              <div className="flex flex-wrap gap-2">
                {presets.map((preset) => {
                  const selected = rejectReason === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setRejectReason(preset);
                        setRejectError('');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        selected
                          ? 'bg-red-600 text-white'
                          : 'bg-[#0B0E14] border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-reject-reason-textarea"
                className="block text-xs font-bold text-slate-300"
              >
                سبب الرفض (يصل للمتقدم في الإشعار وشاشة حالة الطلب)
              </label>
              <textarea
                id="admin-reject-reason-textarea"
                data-testid="admin-reject-reason-input"
                rows={3}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  setRejectError('');
                }}
                placeholder="مثال: المستمسك غير واضح، يرجى إعادة التصوير بإضاءة جيدة..."
                className="w-full p-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-red-500 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500 resize-none"
              />
            </div>

            {rejectError && (
              <div
                role="alert"
                className="rounded-xl bg-[#2A1215] border border-red-500/40 px-3.5 py-2.5 text-xs font-bold text-red-300 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{rejectError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={requestClose}
                className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                data-testid="admin-confirm-reject-btn"
                className="h-10 px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>تأكيد الرفض وإرسال الإشعار</span>
              </button>
            </div>
              </form>
            </>
          )}
        </FullScreenModal>
      )}
    </section>
  );
}
