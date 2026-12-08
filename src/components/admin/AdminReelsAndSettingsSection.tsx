import { useEffect, useMemo, useState } from 'react';
import {
  Clapperboard,
  Eye,
  EyeOff,
  Heart,
  KeyRound,
  Mail,
  Phone,
  Play,
  Power,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminSettings, AppState, ProductReel } from '../../types/marketplace';
import { formatIQD } from '../../utils/marketplace';
import {
  hashAdminPassword,
  resolveAdminCredentials,
  validateAdminCredentialsForm,
} from '../../utils/adminAuth';
import {
  resolveSystemSettings,
  validateAdminSystemSettingsForm,
} from '../../utils/adminDashboard';
import { FullScreenModal } from '../FullScreenModal';
import { ResilientImage } from '../ResilientImage';
import { AutoApproveMerchantsToggleCard } from './AutoApproveMerchantsToggleCard';

interface AdminReelsAndSettingsSectionProps {
  state: AppState;
  onDeleteReel: (reelId: string, merchantId: string) => void;
  onUpdateSettings: (settings: AdminSettings) => void;
  onFeedback: (type: 'success' | 'error', text: string) => void;
}

type SubTab = 'reels' | 'settings';

export function AdminReelsAndSettingsSection({
  state,
  onDeleteReel,
  onUpdateSettings,
  onFeedback,
}: AdminReelsAndSettingsSectionProps) {
  const [subTab, setSubTab] = useState<SubTab>('reels');

  // Reels Moderation state
  const [reelQuery, setReelQuery] = useState('');
  const [confirmDeleteReelId, setConfirmDeleteReelId] = useState<string | null>(null);
  const [previewReel, setPreviewReel] = useState<ProductReel | null>(null);

  // Dynamic System Settings state (Unified v2 pricing — zero legacy 250/1000 fields)
  const resolved = resolveSystemSettings(state.settings);
  const [deliveryFeeInput, setDeliveryFeeInput] = useState(String(resolved.deliveryFee));
  const [extraKmFeeInput, setExtraKmFeeInput] = useState(String(resolved.extraKmFee));
  const [maxDeliveryFeeInput, setMaxDeliveryFeeInput] = useState(String(resolved.maxDeliveryFee));
  const [maxCoverageKmInput, setMaxCoverageKmInput] = useState(String(resolved.maxCoverageKm));
  const [deliveryAppSharePercentInput, setDeliveryAppSharePercentInput] = useState(
    String(resolved.deliveryAppSharePercent)
  );
  const [courierDebtLimitInput, setCourierDebtLimitInput] = useState(
    String(resolved.courierDebtLimitIqd)
  );
  const [supportPhone1Input, setSupportPhone1Input] = useState(resolved.supportPhone1);
  const [supportPhone2Input, setSupportPhone2Input] = useState(resolved.supportPhone2);
  const [settingsError, setSettingsError] = useState('');

  useEffect(() => {
    const next = resolveSystemSettings(state.settings);
    setDeliveryFeeInput(String(next.deliveryFee));
    setExtraKmFeeInput(String(next.extraKmFee));
    setMaxDeliveryFeeInput(String(next.maxDeliveryFee));
    setMaxCoverageKmInput(String(next.maxCoverageKm));
    setDeliveryAppSharePercentInput(String(next.deliveryAppSharePercent));
    setCourierDebtLimitInput(String(next.courierDebtLimitIqd));
    setSupportPhone1Input(next.supportPhone1);
    setSupportPhone2Input(next.supportPhone2);
  }, [state.settings]);

  const parsedAppSharePercent = Number(deliveryAppSharePercentInput);
  const previewCourierSharePercent = Number.isFinite(parsedAppSharePercent)
    ? Math.max(0, Math.min(100, Number((100 - parsedAppSharePercent).toFixed(1))))
    : 80;

  // Admin Login Credentials state
  const resolvedAdminCreds = resolveAdminCredentials(state.settings);
  const [adminEmailInput, setAdminEmailInput] = useState(resolvedAdminCreds.email);
  const [adminPhoneInput, setAdminPhoneInput] = useState(resolvedAdminCreds.phone);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminConfirmPasswordInput, setAdminConfirmPasswordInput] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [showAdminConfirmPass, setShowAdminConfirmPass] = useState(false);
  const [credentialsError, setCredentialsError] = useState('');

  const merchantMap = useMemo(
    () => new Map(state.merchants.map((m) => [m.id, m])),
    [state.merchants]
  );
  const productMap = useMemo(
    () => new Map(state.products.map((p) => [p.id, p])),
    [state.products]
  );

  const likesCountByReel = useMemo(() => {
    const counts = new Map<string, number>();
    for (const like of state.reelLikes ?? []) {
      counts.set(like.reelId, (counts.get(like.reelId) ?? 0) + 1);
    }
    return counts;
  }, [state.reelLikes]);

  const reels = state.productReels ?? [];
  const filteredReels = useMemo(() => {
    const q = reelQuery.trim().toLowerCase();
    return [...reels]
      .filter((reel) => {
        if (!q) return true;
        const merchant = merchantMap.get(reel.merchantId);
        const product = reel.productId ? productMap.get(reel.productId) : undefined;
        return (
          reel.caption.toLowerCase().includes(q) ||
          (merchant?.storeName ?? '').toLowerCase().includes(q) ||
          (product?.name ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [reels, reelQuery, merchantMap, productMap]);

  const handleSaveSystemSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    const validation = validateAdminSystemSettingsForm({
      deliveryFee: deliveryFeeInput,
      extraKmFee: extraKmFeeInput,
      maxDeliveryFee: maxDeliveryFeeInput,
      maxCoverageKm: maxCoverageKmInput,
      deliveryAppSharePercent: deliveryAppSharePercentInput,
      courierDebtLimitIqd: courierDebtLimitInput,
      supportPhone1: supportPhone1Input,
      supportPhone2: supportPhone2Input,
    });
    if (!validation.ok || !validation.values) {
      setSettingsError(validation.error ?? 'يرجى التحقق من صحة القيم المدخلة');
      return;
    }
    onUpdateSettings({
      ...state.settings,
      ...validation.values,
    });
    setSupportPhone1Input(validation.values.supportPhone1);
    setSupportPhone2Input(validation.values.supportPhone2);
    onFeedback('success', 'تم حفظ إعدادات التطبيق المركزية وتطبيقها فوراً على جميع الواجهات');
  };

  const handleSaveAdminCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredentialsError('');
    const effectivePassword =
      adminPasswordInput.trim() || resolvedAdminCreds.password;
    const effectiveConfirm = adminPasswordInput.trim()
      ? adminConfirmPasswordInput.trim()
      : effectivePassword;
    const res = validateAdminCredentialsForm({
      email: adminEmailInput,
      phone: adminPhoneInput,
      password: effectivePassword,
      confirmPassword: effectiveConfirm,
    });
    if (!res.ok || !res.normalized) {
      setCredentialsError(res.error ?? 'تعذر حفظ بيانات الدخول، يرجى التحقق من الحقول');
      return;
    }
    const hashedPassword = await hashAdminPassword(res.normalized.password);
    onUpdateSettings({
      ...state.settings,
      adminCredentials: {
        ...res.normalized,
        password: hashedPassword,
      },
    });
    setAdminEmailInput(res.normalized.email);
    setAdminPhoneInput(res.normalized.phone);
    setAdminPasswordInput('');
    setAdminConfirmPasswordInput('');
    onFeedback('success', 'تم تحديث وحفظ بيانات تسجيل دخول لوحة الإدارة في Supabase بنجاح');
  };

  return (
    <section
      aria-labelledby="admin-reels-settings-heading"
      data-testid="admin-section-reels_settings"
      className="space-y-5"
    >
      {/* Header & Sub-Tab Switcher */}
      <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 id="admin-reels-settings-heading" className="text-base font-extrabold text-white">
            الرقابة وإعدادات النظام المركزية
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            مراقبة فيديوهات الريلز المنشورة وحذف المخالف، وتعديل تسعيرة التوصيل والعمولات وأرقام الدعم ديناميكياً.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="أقسام الريلز والإعدادات"
          className="inline-flex rounded-xl bg-[#0B0E14] border border-slate-800 p-1 gap-1 self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'reels'}
            data-testid="admin-subtab-reels"
            onClick={() => setSubTab('reels')}
            className={`h-9 px-4 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              subTab === 'reels'
                ? 'bg-[#D4A243] text-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
            <span>مراقبة الريلز ({reels.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'settings'}
            data-testid="admin-subtab-settings"
            onClick={() => setSubTab('settings')}
            className={`h-9 px-4 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              subTab === 'settings'
                ? 'bg-[#D4A243] text-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            <span>إعدادات التطبيق</span>
          </button>
        </div>
      </div>

      {/* Sub-Tab 1: Reels Moderation */}
      {subTab === 'reels' && (
        <div data-testid="admin-reels-moderation-panel" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <label htmlFor="admin-reels-search" className="sr-only">
                ابحث في فيديوهات الريلز
              </label>
              <Search
                className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="admin-reels-search"
                type="search"
                value={reelQuery}
                onChange={(e) => setReelQuery(e.target.value)}
                placeholder="بحث بوصف الفيديو، اسم المتجر، أو المنتج..."
                className="w-full h-10 pr-10 pl-3 rounded-xl bg-[#121722] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <span className="text-xs text-slate-400">
              إجمالي المقاطع المعروضة:{' '}
              <strong className="font-mono-num text-white">{filteredReels.length}</strong>
            </span>
          </div>

          {filteredReels.length === 0 ? (
            <div className="rounded-2xl bg-[#121722] border border-slate-800 p-10 text-center space-y-2">
              <Clapperboard className="w-8 h-8 text-slate-600 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-white">لا توجد فيديوهات ريلز مطابقة حالياً</p>
              <p className="text-xs text-slate-400">
                سيظهر هنا أي مقطع فيديو ريلز ينشره التجار للمراجعة والرقابة.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredReels.map((reel) => {
                const merchant = merchantMap.get(reel.merchantId);
                const product = reel.productId ? productMap.get(reel.productId) : undefined;
                const likesCount = likesCountByReel.get(reel.id) ?? 0;
                const isConfirming = confirmDeleteReelId === reel.id;

                return (
                  <article
                    key={reel.id}
                    data-testid={`admin-reel-card-${reel.id}`}
                    className="rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewReel(reel)}
                      aria-label={`معاينة فيديو الريلز لمتجر ${merchant?.storeName ?? 'شوملي مول'}`}
                      className="relative aspect-[16/10] w-full bg-[#0B0E14] overflow-hidden group cursor-pointer"
                    >
                      {reel.posterUrl ? (
                        <ResilientImage
                          src={reel.posterUrl}
                          alt={reel.caption}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-500">
                          <Clapperboard className="w-8 h-8" aria-hidden="true" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                      <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-black/70 text-white text-[11px] font-mono-num font-bold">
                        {reel.durationSeconds} ثانية
                      </span>
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="w-11 h-11 rounded-full bg-black/65 border border-white/25 text-white flex items-center justify-center group-hover:bg-[#D4A243] group-hover:text-black transition-colors">
                          <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                        </span>
                      </span>
                    </button>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-[#F5D076] truncate">
                            {merchant?.storeName ?? 'متجر الشوملي'}
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-400 font-mono-num shrink-0">
                            <Heart className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                            {likesCount}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed line-clamp-2">
                          {reel.caption}
                        </p>
                        {product ? (
                          <p className="text-[11px] text-slate-400 truncate">
                            المنتج المرتبط: {product.name} ·{' '}
                            <span className="font-mono-num text-slate-200">
                              {formatIQD(product.price)}
                            </span>
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#60A5FA] font-bold truncate">
                            ريلز عام للمتجر (بدون منتج مرتبط)
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-800/90 flex items-center justify-between gap-2">
                        {isConfirming ? (
                          <div className="w-full flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-red-300">تأكيد الحذف؟</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteReelId(null)}
                                className="h-8 px-2.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                              >
                                إلغاء
                              </button>
                              <button
                                type="button"
                                data-testid={`admin-confirm-delete-reel-${reel.id}`}
                                onClick={() => {
                                  onDeleteReel(reel.id, reel.merchantId);
                                  setConfirmDeleteReelId(null);
                                }}
                                className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold cursor-pointer"
                              >
                                حذف نهائي
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setPreviewReel(reel)}
                              className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                            >
                              معاينة
                            </button>
                            <button
                              type="button"
                              data-testid={`admin-delete-reel-btn-${reel.id}`}
                              onClick={() => setConfirmDeleteReelId(reel.id)}
                              className="h-8 px-3 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>حذف المخالف</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab 2: Central System Settings */}
      {subTab === 'settings' && (
        <div data-testid="admin-system-settings-panel" className="space-y-6">
          <AutoApproveMerchantsToggleCard
            enabled={Boolean(state.settings.autoApproveMerchants)}
            onToggle={(nextEnabled) => {
              onUpdateSettings({
                ...state.settings,
                autoApproveMerchants: nextEnabled,
              });
              onFeedback(
                'success',
                nextEnabled
                  ? 'تم تفعيل القبول التلقائي لطلبات المتاجر وحفظه في قاعدة البيانات'
                  : 'تم إيقاف القبول التلقائي — عادت طلبات المتاجر الجديدة للوضع اليدوي'
              );
            }}
            testIdPrefix="settings-auto-approve-merchants"
          />

          {/* Dynamic Pricing, Coverage & Support Numbers Form */}
          <form
            onSubmit={handleSaveSystemSettings}
            className="rounded-2xl bg-[#121722] border border-slate-800 p-5 sm:p-6 space-y-6"
          >
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                تسعيرة التوصيل، التغطية، والعمولات
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                أي تعديل يُحفظ هنا يُطبق ديناميكياً على التطبيق دون الحاجة لتعديل الكود.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="sys-delivery-fee"
                  className="block text-xs font-bold text-slate-200 mb-1.5"
                >
                  الرسوم الأساسية للتوصيل — أول 3 كم (د.ع)
                </label>
                <input
                  id="sys-delivery-fee"
                  data-testid="admin-setting-delivery-fee"
                  type="number"
                  min="0"
                  step="50"
                  dir="ltr"
                  value={deliveryFeeInput}
                  onChange={(e) => setDeliveryFeeInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
                <p className="text-[11px] text-slate-400 mt-1">تشمل المسافة من 0 إلى 3 كم</p>
              </div>

              <div>
                <label
                  htmlFor="sys-extra-km-fee"
                  className="block text-xs font-bold text-slate-200 mb-1.5"
                >
                  سعر الكيلومتر الإضافي بعد 3 كم (د.ع)
                </label>
                <input
                  id="sys-extra-km-fee"
                  data-testid="admin-setting-extra-km-fee"
                  type="number"
                  min="0"
                  step="50"
                  dir="ltr"
                  value={extraKmFeeInput}
                  onChange={(e) => setExtraKmFeeInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
                <p className="text-[11px] text-slate-400 mt-1">يُضاف عن كل 1 كم إضافي أو جزء منه</p>
              </div>

              <div>
                <label
                  htmlFor="sys-max-delivery-fee"
                  className="block text-xs font-bold text-slate-200 mb-1.5"
                >
                  السقف الأعلى لأجرة التوصيل (د.ع)
                </label>
                <input
                  id="sys-max-delivery-fee"
                  data-testid="admin-setting-max-delivery-fee"
                  type="number"
                  min="0"
                  step="250"
                  dir="ltr"
                  value={maxDeliveryFeeInput}
                  onChange={(e) => setMaxDeliveryFeeInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
                <p className="text-[11px] text-slate-400 mt-1">الحد الأقصى مهما زادت المسافة داخل النطاق</p>
              </div>

              <div>
                <label
                  htmlFor="sys-max-coverage-km"
                  className="block text-xs font-bold text-slate-200 mb-1.5"
                >
                  أقصى مسافة تغطية (كم)
                </label>
                <input
                  id="sys-max-coverage-km"
                  data-testid="admin-setting-max-coverage-km"
                  type="number"
                  min="1"
                  max="200"
                  dir="ltr"
                  value={maxCoverageKmInput}
                  onChange={(e) => setMaxCoverageKmInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
                <p className="text-[11px] text-slate-400 mt-1">تُحسب عبر هافرساين × 1.3 (معامل الطرق)</p>
              </div>

              <div>
                <label
                  htmlFor="sys-delivery-app-share-percent"
                  className="block text-xs font-bold text-slate-200 mb-1.5"
                >
                  حصة التطبيق من التوصيل (%)
                </label>
                <input
                  id="sys-delivery-app-share-percent"
                  data-testid="admin-setting-delivery-app-share-percent"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  dir="ltr"
                  value={deliveryAppSharePercentInput}
                  onChange={(e) => setDeliveryAppSharePercentInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
                <p className="text-[11px] text-emerald-400 font-bold mt-1">
                  حصة المندوب التلقائية: {previewCourierSharePercent}% من أجرة التوصيل
                </p>
              </div>

              <div>
                <label
                  htmlFor="sys-courier-debt-limit"
                  className="block text-xs font-bold text-slate-200 mb-1.5"
                >
                  سقف تصفية حساب المندوب (د.ع)
                </label>
                <input
                  id="sys-courier-debt-limit"
                  data-testid="admin-setting-courier-debt-limit"
                  type="number"
                  min="1000"
                  step="5000"
                  dir="ltr"
                  value={courierDebtLimitInput}
                  onChange={(e) => setCourierDebtLimitInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
                <p className="text-[11px] text-slate-400 mt-1">يُوقف استقبال الطلبات عند الوصول لهذا السقف</p>
              </div>
            </div>

            {/* Merchant Billing Tiers Reference Table */}
            <div
              data-testid="admin-settings-merchant-tiers"
              className="pt-4 border-t border-slate-800 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
                <div>
                  <h4 className="text-sm font-extrabold text-white">
                    باقات التجار المعتمدة حسب قسم المتجر
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    يختار التاجر بين الاشتراك الشهري (عمولة 0% على الطلبات لمدة 30 يوماً) أو عمولة نسبة مئوية من قيمة المنتجات فقط.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-1.5">
                  <p className="text-xs font-extrabold text-white">البقالة، الماركت، المخبز، منزلي</p>
                  <p className="text-xs text-[#F5D076] font-mono-num font-bold">
                    اشتراك شهري: 20,000 د.ع
                  </p>
                  <p className="text-xs text-emerald-400 font-bold">أو عمولة 2% على المنتجات</p>
                </div>

                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-1.5">
                  <p className="text-xs font-extrabold text-white">الصيدلية، الحلويات، مكتبة</p>
                  <p className="text-xs text-[#F5D076] font-mono-num font-bold">
                    اشتراك شهري: 25,000 د.ع
                  </p>
                  <p className="text-xs text-emerald-400 font-bold">أو عمولة 4% على المنتجات</p>
                </div>

                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-1.5">
                  <p className="text-xs font-extrabold text-white">المطاعم، الكوزمتك، الملابس، الإلكترونيات</p>
                  <p className="text-xs text-[#F5D076] font-mono-num font-bold">
                    اشتراك شهري: 30,000 د.ع
                  </p>
                  <p className="text-xs text-emerald-400 font-bold">أو عمولة 6% على المنتجات</p>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-4">
              <div>
                <h4 className="text-sm font-extrabold text-white">أرقام الدعم عبر واتساب</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  تُحدّث هذه الأرقام روابط أزرار الدعم المباشر تلقائياً (تبقى مخفية عن العرض النصي للزبائن والشركاء).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="sys-support-phone-1"
                    className="block text-xs font-bold text-slate-200 mb-1.5"
                  >
                    رقم الدعم 1 (التجار والمندوبون)
                  </label>
                  <input
                    id="sys-support-phone-1"
                    data-testid="admin-setting-support-1"
                    type="tel"
                    dir="ltr"
                    value={supportPhone1Input}
                    onChange={(e) => setSupportPhone1Input(e.target.value)}
                    placeholder="07748061798"
                    className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sys-support-phone-2"
                    className="block text-xs font-bold text-slate-200 mb-1.5"
                  >
                    رقم الدعم 2 (خدمة دعم الزبائن)
                  </label>
                  <input
                    id="sys-support-phone-2"
                    data-testid="admin-setting-support-2"
                    type="tel"
                    dir="ltr"
                    value={supportPhone2Input}
                    onChange={(e) => setSupportPhone2Input(e.target.value)}
                    placeholder="07712864979"
                    className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                  />
                </div>
              </div>
            </div>

            {settingsError && (
              <p role="alert" className="text-xs font-bold text-red-400">
                {settingsError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                data-testid="admin-save-system-settings-btn"
                className="h-11 px-6 rounded-xl bg-[#D4A243] hover:bg-[#E4B859] text-black text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                حفظ إعدادات التطبيق
              </button>
            </div>
          </form>

          {/* Admin Login Credentials Form */}
          <form
            onSubmit={handleSaveAdminCredentials}
            className="rounded-2xl bg-[#121722] border border-slate-800 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#F5D076]" aria-hidden="true" />
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-white">
                  أمان تسجيل دخول لوحة الإدارة
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  تعيين البريد الإلكتروني أو رقم الهاتف وكلمة المرور الخاصة بدخول الإدارة.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="admin-settings-email"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-200 mb-1.5"
                >
                  <Mail className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>البريد الإلكتروني</span>
                </label>
                <input
                  id="admin-settings-email"
                  type="email"
                  dir="ltr"
                  value={adminEmailInput}
                  onChange={(e) => setAdminEmailInput(e.target.value)}
                  placeholder="admin@shomalimall.iq"
                  className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-settings-phone"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-200 mb-1.5"
                >
                  <Phone className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>رقم الهاتف</span>
                </label>
                <input
                  id="admin-settings-phone"
                  type="tel"
                  dir="ltr"
                  value={adminPhoneInput}
                  onChange={(e) => setAdminPhoneInput(e.target.value)}
                  placeholder="07801234567"
                  className="w-full h-11 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-settings-password"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-200 mb-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  <span>كلمة المرور</span>
                </label>
                <div className="relative">
                  <input
                    id="admin-settings-password"
                    type={showAdminPass ? 'text' : 'password'}
                    dir="ltr"
                    value={adminPasswordInput}
                    onChange={(e) => setAdminPasswordInput(e.target.value)}
                    className="w-full h-11 pl-11 pr-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPass((p) => !p)}
                    aria-label={showAdminPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-settings-confirm-password"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-200 mb-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  <span>تأكيد كلمة المرور</span>
                </label>
                <div className="relative">
                  <input
                    id="admin-settings-confirm-password"
                    type={showAdminConfirmPass ? 'text' : 'password'}
                    dir="ltr"
                    value={adminConfirmPasswordInput}
                    onChange={(e) => setAdminConfirmPasswordInput(e.target.value)}
                    className="w-full h-11 pl-11 pr-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminConfirmPass((p) => !p)}
                    aria-label={
                      showAdminConfirmPass ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'
                    }
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    {showAdminConfirmPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {credentialsError && (
              <p role="alert" className="text-xs font-bold text-red-400">
                {credentialsError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-slate-400">
                تُحفظ كلمة المرور مشفرة بشكل آمن في قاعدة بيانات Supabase
              </span>

              <button
                type="submit"
                className="h-10 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer"
              >
                حفظ بيانات الدخول
              </button>
            </div>
          </form>

          {/* Emergency App Pause Switch */}
          <div className="rounded-2xl bg-[#121722] border border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-extrabold text-white">إيقاف التطبيق مؤقتاً (وضع الصيانة)</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                عند التفعيل، يتوقف الزبائن والتجار والمناديب عن استقبال وتقديم الطلبات مؤقتاً.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={state.settings.isAppPaused}
              onClick={() =>
                onUpdateSettings({
                  ...state.settings,
                  isAppPaused: !state.settings.isAppPaused,
                })
              }
              className={`h-10 px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                state.settings.isAppPaused
                  ? 'bg-red-600 hover:bg-red-500 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200'
              }`}
            >
              <Power className="w-4 h-4" aria-hidden="true" />
              <span>
                {state.settings.isAppPaused ? 'التطبيق متوقف (اضغط للتشغيل)' : 'إيقاف التطبيق مؤقتاً'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Reel Video Preview Modal */}
      {previewReel && (
        <FullScreenModal
          onClose={() => setPreviewReel(null)}
          ariaLabelledBy="admin-reel-preview-title"
          maxWidthClass="sm:max-w-lg"
          surface="dark"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 px-5 py-4 border-b border-slate-800 bg-[#121722] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 id="admin-reel-preview-title" className="text-sm font-extrabold text-white truncate">
                    معاينة فيديو الريلز · {merchantMap.get(previewReel.merchantId)?.storeName ?? 'متجر الشوملي'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق المعاينة"
                  className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="rounded-xl overflow-hidden bg-black aspect-[9/14] max-h-[60vh] mx-auto">
                  <video
                    src={previewReel.videoUrl}
                    poster={previewReel.posterUrl}
                    controls
                    playsInline
                    className="w-full h-full object-contain"
                  />
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{previewReel.caption}</p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={requestClose}
                    className="h-10 px-4 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    إغلاق
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteReel(previewReel.id, previewReel.merchantId);
                      setPreviewReel(null);
                    }}
                    className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>حذف الفيديو المخالف</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </FullScreenModal>
      )}
    </section>
  );
}
