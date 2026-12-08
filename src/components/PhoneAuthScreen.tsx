import { useEffect, useMemo, useRef, useState } from 'react';
import { FullScreenModal } from './FullScreenModal';
import {
  AlertCircle,
  Phone,
  User,
  Store,
  Bike,
  ArrowRight,
  CheckCircle2,
  MapPin,
  Home,
  Navigation,
  Upload,
  Trash2,
  X,
  KeyRound,
  LogIn,
  Car,
  Hash,
  Wallet,
  Send,
  ChevronDown,
  Check,
  Lock,
  Eye,
  EyeOff,
  MessageCircle,
  HelpCircle,
  Tag,
  LayoutGrid,
  FileText,
  UserPlus,
  Copy,
} from 'lucide-react';
import type {
  AppState,
  CategoryId,
  CourierStatus,
  GeoCoordinates,
  MerchantBillingPlanType,
  MerchantStatus,
  SettlementCycle,
} from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import { normalizeDigits } from '../utils/cards';
import {
  COURIER_FORGOT_CODE_WHATSAPP_MESSAGE,
  COURIER_VEHICLE_OPTIONS,
  countCompletedCourierDocuments,
  getCourierAuthHeaderSubtitle,
  getCourierStatus,
  isValidCourierPhone,
  validateCourierLoginForm,
} from '../utils/courierAuth';
import {
  buildWhatsAppSupportUrl,
  getSupportWhatsAppLineForRole,
} from '../utils/supportContact';
import {
  CUSTOMER_DELIVERY_TERMS_LABEL,
  CUSTOMER_FORGOT_CODE_WHATSAPP_MESSAGE,
  getCustomerAuthHeaderCopy,
  isValidCustomerPhone,
  validateCustomerLoginForm,
} from '../utils/customerAuth';
import {
  MERCHANT_COMMISSION_MODAL_BODY,
  MERCHANT_COMMISSION_MODAL_TITLE,
  MERCHANT_FORGOT_CODE_WHATSAPP_MESSAGE,
  MERCHANT_STORE_TYPE_OPTIONS,
  buildDefaultStoreLogoDataUrl,
  getMerchantAuthHeaderCopy,
  inferCategoryFromStoreType,
  isDuplicateStoreName,
  isValidMerchantPhone,
  validateMerchantRegistrationForm,
} from '../utils/merchantAuth';
import {
  COURIER_SETTLEMENT_CYCLE,
  SETTLEMENT_CYCLE_LABELS,
  SETTLEMENT_CYCLE_OPTIONS,
  getMerchantSettlementCheckboxLabel,
  normalizeSettlementCycle,
} from '../utils/settlement';
import {
  isValidAccessCode,
  normalizeAccessCode,
  validateNewAccessCode,
} from '../utils/accountCode';
import {
  DUPLICATE_PHONE_ERROR_MESSAGE,
  checkPhoneDuplicateInState,
  checkPhoneDuplicateInSupabase,
} from '../utils/phoneUniqueness';
import type { ResolvedLocationResult } from '../utils/geolocation';
import type { ThemeMode } from '../utils/theme';
import { ThemeToggleButton } from './ThemeToggleButton';
import { LocateMeButton } from './LocateMeButton';
import { ShomaliLocationPickerMap } from './ShomaliLocationPickerMap';
import { CourierDocumentCaptureCard } from './CourierDocumentCapture';
import { MerchantBillingPlanSelector } from './MerchantBillingPlanSelector';

export interface MerchantAuthResult {
  ok: boolean;
  status?: MerchantStatus;
  autoApproved?: boolean;
  merchantId?: string;
  accessCode?: string;
  storeName?: string;
  message?: string;
  error?: string;
}

export interface CourierAuthResult {
  ok: boolean;
  status?: CourierStatus;
  message?: string;
  error?: string;
}

interface PhoneAuthScreenProps {
  role: 'customer' | 'merchant' | 'courier';
  state: AppState;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBack: () => void;
  onOpenPrivacyPolicy: () => void;
  onSubmitCustomer: (payload: {
    name: string;
    phone: string;
    accessCode: string;
    address: string;
    streetName: string;
    landmark: string;
    backupPhone?: string;
    coords?: GeoCoordinates;
  }) =>
    | { ok: boolean; error?: string }
    | Promise<{ ok: boolean; error?: string }>
    | void;
  onSubmitMerchant: (payload: {
    storeName: string;
    ownerName: string;
    phone: string;
    accessCode: string;
    storeType: string;
    category: Exclude<CategoryId, 'all'>;
    address: string;
    bio: string;
    image?: string;
    openTime: string;
    closeTime: string;
    isOpen: boolean;
    settlementCycle: SettlementCycle;
    billingPlan: MerchantBillingPlanType;
    coords?: GeoCoordinates;
  }) => MerchantAuthResult | Promise<MerchantAuthResult>;
  onSubmitCourier: (payload: {
    name: string;
    phone: string;
    accessCode: string;
    vehicleInfo: string;
    plateNumber: string;
    residenceAddress: string;
    nationalIdFrontImage: string;
    nationalIdBackImage: string;
    residenceCardImage: string;
    residenceCardBackImage: string;
    settlementCycle: SettlementCycle;
    coords?: GeoCoordinates;
  }) => CourierAuthResult | Promise<CourierAuthResult>;
  onLoginCustomerWithCode: (
    phone: string,
    accessCode: string
  ) => { ok: boolean; error?: string } | Promise<{ ok: boolean; error?: string }>;
  onLoginMerchantWithCode: (
    phone: string,
    accessCode: string
  ) => MerchantAuthResult | Promise<MerchantAuthResult>;
  onLoginCourierWithCode: (
    phone: string,
    accessCode: string
  ) => CourierAuthResult | Promise<CourierAuthResult>;
}

export function PhoneAuthScreen({
  role,
  state,
  theme,
  onToggleTheme,
  onBack,
  onOpenPrivacyPolicy,
  onSubmitCustomer,
  onSubmitMerchant,
  onSubmitCourier,
  onLoginCustomerWithCode,
  onLoginMerchantWithCode,
  onLoginCourierWithCode,
}: PhoneAuthScreenProps) {
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [phone, setPhone] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginAccessCode, setLoginAccessCode] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [showRegisterAccessCode, setShowRegisterAccessCode] = useState(false);
  const [showLoginAccessCode, setShowLoginAccessCode] = useState(false);
  const [showAdminSupportModal, setShowAdminSupportModal] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');

  // Customer specific fields
  const [streetName, setStreetName] = useState('');
  const [landmark, setLandmark] = useState('');
  const [backupPhone, setBackupPhone] = useState('');
  const [agreedDeliveryTerms, setAgreedDeliveryTerms] = useState(false);

  // Merchant specific fields
  const [storeName, setStoreName] = useState('');
  const [storeType, setStoreType] = useState('');
  const [category, setCategory] = useState<Exclude<CategoryId, 'all'>>('produce');
  const [bio, setBio] = useState('');
  const [storeLogo, setStoreLogo] = useState('');
  const [openTime, setOpenTime] = useState('08:00');
  const [closeTime, setCloseTime] = useState('23:00');
  const [isStoreOpen, setIsStoreOpen] = useState(true);
  const [agreedCommissionTerms, setAgreedCommissionTerms] = useState(false);
  const [agreedSettlementTerms, setAgreedSettlementTerms] = useState(false);
  const [pendingReviewMessage, setPendingReviewMessage] = useState('');
  const [agreedPrivacyPolicy, setAgreedPrivacyPolicy] = useState(false);
  const [showCommissionModal, setShowCommissionModal] = useState(false);
  const [settlementCycle, setSettlementCycle] = useState<SettlementCycle>('weekly');
  const [billingPlan, setBillingPlan] = useState<MerchantBillingPlanType>('commission');

  // Courier KYC fields
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [residenceAddress, setResidenceAddress] = useState('');
  const [nationalIdFrontImage, setNationalIdFrontImage] = useState('');
  const [nationalIdBackImage, setNationalIdBackImage] = useState('');
  const [residenceCardImage, setResidenceCardImage] = useState('');
  const [residenceCardBackImage, setResidenceCardBackImage] = useState('');

  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  const [detectedCoords, setDetectedCoords] = useState<GeoCoordinates | undefined>(undefined);
  const [locationNotice, setLocationNotice] = useState('');
  const [matchedNotice, setMatchedNotice] = useState('');
  const [error, setError] = useState('');
  const [remoteDuplicatePhoneError, setRemoteDuplicatePhoneError] = useState('');
  const [registerSubmitting, setRegisterSubmitting] = useState(false);
  const [autoApprovedMerchant, setAutoApprovedMerchant] = useState<{
    storeName: string;
    phone: string;
    accessCode: string;
    message: string;
  } | null>(null);
  const [copiedAutoCode, setCopiedAutoCode] = useState(false);
  const [enteringAutoStore, setEnteringAutoStore] = useState(false);

  const newCodeValidation = useMemo(() => validateNewAccessCode(accessCode), [accessCode]);

  const customerValidation = useMemo(
    () =>
      validateCustomerLoginForm({
        phone,
        name,
        address,
        streetName,
        landmark,
        backupPhone,
        agreedDeliveryTerms,
        agreedPrivacyPolicy,
      }),
    [
      phone,
      name,
      address,
      streetName,
      landmark,
      backupPhone,
      agreedDeliveryTerms,
      agreedPrivacyPolicy,
    ]
  );

  const merchantValidation = useMemo(
    () =>
      validateMerchantRegistrationForm({
        phone,
        storeName,
        ownerName: name,
        storeType,
        category,
        address,
        bio,
        openTime,
        closeTime,
        agreedCommissionTerms,
        agreedSettlementTerms,
        agreedPrivacyPolicy,
        settlementCycle,
        existingMerchants: state.merchants,
      }),
    [
      phone,
      storeName,
      name,
      storeType,
      category,
      address,
      bio,
      openTime,
      closeTime,
      agreedCommissionTerms,
      agreedSettlementTerms,
      agreedPrivacyPolicy,
      settlementCycle,
      state.merchants,
    ]
  );

  const courierValidation = useMemo(
    () =>
      validateCourierLoginForm({
        phone,
        name,
        vehicleInfo,
        plateNumber,
        residenceAddress,
        nationalIdFrontImage,
        nationalIdBackImage,
        residenceCardImage,
        residenceCardBackImage,
        agreedPrivacyPolicy,
      }),
    [
      phone,
      name,
      vehicleInfo,
      plateNumber,
      residenceAddress,
      nationalIdFrontImage,
      nationalIdBackImage,
      residenceCardImage,
      residenceCardBackImage,
      agreedPrivacyPolicy,
    ]
  );

  const courierDocsProgress = useMemo(
    () =>
      countCompletedCourierDocuments({
        nationalIdFrontImage,
        nationalIdBackImage,
        residenceCardImage,
        residenceCardBackImage,
      }),
    [
      nationalIdFrontImage,
      nationalIdBackImage,
      residenceCardImage,
      residenceCardBackImage,
    ]
  );

  const defaultStoreLogoUrl = useMemo(
    () => buildDefaultStoreLogoDataUrl(storeName),
    [storeName]
  );

  const cleanPhoneDigits = normalizeDigits(phone);

  const localDuplicatePhoneCheck = useMemo(
    () =>
      authMode === 'register'
        ? checkPhoneDuplicateInState(state, cleanPhoneDigits)
        : { isDuplicate: false as const },
    [authMode, state, cleanPhoneDigits]
  );

  useEffect(() => {
    if (authMode !== 'register' || !/^07\d{9}$/.test(cleanPhoneDigits)) {
      setRemoteDuplicatePhoneError('');
      return;
    }
    if (localDuplicatePhoneCheck.isDuplicate) {
      setRemoteDuplicatePhoneError('');
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkPhoneDuplicateInSupabase(cleanPhoneDigits).then((res) => {
        if (cancelled) return;
        setRemoteDuplicatePhoneError(
          res.isDuplicate ? (res.error ?? DUPLICATE_PHONE_ERROR_MESSAGE) : ''
        );
      });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authMode, cleanPhoneDigits, localDuplicatePhoneCheck.isDuplicate]);

  const duplicatePhoneError =
    authMode === 'register'
      ? localDuplicatePhoneCheck.isDuplicate
        ? (localDuplicatePhoneCheck.error ?? DUPLICATE_PHONE_ERROR_MESSAGE)
        : remoteDuplicatePhoneError
      : '';

  const duplicateStoreNameDetected =
    role === 'merchant' &&
    storeName.trim().length >= 2 &&
    isDuplicateStoreName(storeName, state.merchants, cleanPhoneDigits);

  const handleLocated = (result: ResolvedLocationResult) => {
    setDetectedCoords(result.coords);
    if (role === 'courier') {
      setResidenceAddress(result.formattedAddress);
    } else {
      setAddress(result.formattedAddress);
    }
    setLocationNotice(
      result.isInsideShomali
        ? `تم تحديد موقعك في ${result.nearestNeighborhood}`
        : `تم التقاط موقعك بنجاح (${result.coords.lat.toFixed(4)}, ${result.coords.lng.toFixed(4)})`
    );
  };

  const handlePhoneChange = (rawValue: string) => {
    setPhone(rawValue);
    setError('');
    setPendingReviewMessage('');
    setMatchedNotice('');
    setRemoteDuplicatePhoneError('');
  };

  const handleSwitchToLoginWithCurrentPhone = () => {
    setLoginPhone(cleanPhoneDigits);
    setError('');
    setPendingReviewMessage('');
    setMatchedNotice('');
    setAuthMode('login');
  };

  const handleStoreLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح لشعار المتجر');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setStoreLogo(reader.result);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleReturningLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginSubmitting) return;
    setError('');
    setPendingReviewMessage('');
    const cleanPhone = normalizeDigits(loginPhone);
    const cleanCode = normalizeAccessCode(loginAccessCode);

    setLoginSubmitting(true);
    try {
      if (role === 'customer') {
        const res = await onLoginCustomerWithCode(cleanPhone, cleanCode);
        if (!res.ok) {
          setError(res.error ?? 'تعذر تسجيل الدخول، تأكد من الرقم والرمز الخاص');
        }
        return;
      }

      if (role === 'courier') {
        const res = await onLoginCourierWithCode(cleanPhone, cleanCode);
        if (!res.ok) {
          setError(res.error ?? 'تعذر تسجيل الدخول، تأكد من الرقم والرمز الخاص');
          return;
        }
        if (res.status === 'pending' && res.message) {
          setPendingReviewMessage(res.message);
        }
        return;
      }

      const res = await onLoginMerchantWithCode(cleanPhone, cleanCode);
      if (!res.ok) {
        setError(res.error ?? 'تعذر تسجيل الدخول، تأكد من الرقم والرمز الخاص');
        return;
      }
      if (res.status === 'pending' && res.message) {
        setPendingReviewMessage(res.message);
      }
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (registerSubmitting) return;
    setError('');
    setPendingReviewMessage('');

    const cleanPhone = normalizeDigits(phone);

    // Strict cross-role duplicate phone guard (instant local check first)
    const localDup = checkPhoneDuplicateInState(state, cleanPhone);
    if (localDup.isDuplicate) {
      const msg = localDup.error ?? DUPLICATE_PHONE_ERROR_MESSAGE;
      setError(msg);
      return;
    }

    const cleanCode = normalizeAccessCode(accessCode);
    const codeCheck = validateNewAccessCode(cleanCode);

    if (!codeCheck.ok) {
      setError(
        codeCheck.error ??
          'الرمز ضعيف: يجب أن لا يقل عن 8 خانات ويحتوي على مزيج من الحروف والأرقام'
      );
      return;
    }

    if (role === 'courier') {
      const check = validateCourierLoginForm({
        phone: cleanPhone,
        name,
        vehicleInfo,
        plateNumber,
        residenceAddress,
        nationalIdFrontImage,
        nationalIdBackImage,
        residenceCardImage,
        residenceCardBackImage,
        agreedPrivacyPolicy,
      });
      if (!check.ok) {
        setError(check.error ?? 'يرجى إكمال جميع الحقول الإجبارية والمستمسكات');
        return;
      }
    } else if (role === 'customer') {
      const check = validateCustomerLoginForm({
        phone: cleanPhone,
        name,
        address,
        streetName,
        landmark,
        backupPhone,
        agreedDeliveryTerms,
        agreedPrivacyPolicy,
      });
      if (!check.ok) {
        setError(check.error ?? 'يرجى إكمال جميع الحقول الإجبارية والموافقة على شروط التوصيل');
        return;
      }
    } else {
      const check = validateMerchantRegistrationForm({
        phone: cleanPhone,
        storeName,
        ownerName: name,
        storeType,
        category,
        address,
        bio,
        openTime,
        closeTime,
        agreedCommissionTerms,
        agreedSettlementTerms,
        agreedPrivacyPolicy,
        settlementCycle,
        existingMerchants: state.merchants,
      });
      if (!check.ok) {
        setError(check.error ?? 'يرجى إكمال جميع الحقول الإجبارية والموافقة على الشروط');
        return;
      }
    }

    setRegisterSubmitting(true);
    try {
      // Verify remotely against Supabase before allowing any new account creation
      if (/^07\d{9}$/.test(cleanPhone)) {
        const remoteDup = await checkPhoneDuplicateInSupabase(cleanPhone);
        if (remoteDup.isDuplicate) {
          const msg = remoteDup.error ?? DUPLICATE_PHONE_ERROR_MESSAGE;
          setRemoteDuplicatePhoneError(msg);
          setError(msg);
          return;
        }
      }

      if (role === 'courier') {
        const result = await onSubmitCourier({
          name: name.trim(),
          phone: cleanPhone,
          accessCode: cleanCode,
          vehicleInfo,
          plateNumber: plateNumber.trim(),
          residenceAddress: residenceAddress.trim(),
          nationalIdFrontImage,
          nationalIdBackImage,
          residenceCardImage,
          residenceCardBackImage,
          settlementCycle: COURIER_SETTLEMENT_CYCLE,
          coords: detectedCoords,
        });
        if (!result.ok) {
          setError(result.error ?? 'تعذر إرسال وحفظ طلب تسجيل المندوب في قاعدة البيانات');
          return;
        }
        if (result.status === 'pending' && result.message) {
          setPendingReviewMessage(result.message);
        }
        return;
      }

      if (role === 'customer') {
        const cleanBackup = normalizeDigits(backupPhone);
        const customerRes = await onSubmitCustomer({
          name: name.trim(),
          phone: cleanPhone,
          accessCode: cleanCode,
          address: address.trim(),
          streetName: streetName.trim(),
          landmark: landmark.trim(),
          backupPhone: cleanBackup || undefined,
          coords: detectedCoords,
        });
        if (customerRes && !customerRes.ok) {
          setError(customerRes.error ?? DUPLICATE_PHONE_ERROR_MESSAGE);
        }
        return;
      }

      const result = await onSubmitMerchant({
        storeName: storeName.trim(),
        ownerName: name.trim(),
        phone: cleanPhone,
        accessCode: cleanCode,
        storeType,
        category,
        address: address.trim(),
        bio: bio.trim(),
        image: storeLogo || undefined,
        openTime,
        closeTime,
        isOpen: isStoreOpen,
        settlementCycle,
        billingPlan,
        coords: detectedCoords,
      });

      if (!result.ok) {
        setError(result.error ?? 'تعذر إرسال وحفظ طلب تسجيل المتجر في قاعدة البيانات');
        return;
      }

      if (result.status === 'approved' && result.autoApproved) {
        setPendingReviewMessage('');
        setAutoApprovedMerchant({
          storeName: result.storeName || storeName.trim(),
          phone: cleanPhone,
          accessCode: result.accessCode || cleanCode,
          message:
            result.message ||
            'تم قبول وتفعيل متجرك تلقائيًا! يمكنك الدخول الآن إلى لوحة متجرك',
        });
        return;
      }

      if (result.status === 'pending' && result.message) {
        setPendingReviewMessage(result.message);
      }
    } finally {
      setRegisterSubmitting(false);
    }
  };

  const customerHeaderCopy = getCustomerAuthHeaderCopy(authMode);
  const merchantHeaderCopy = getMerchantAuthHeaderCopy(authMode);

  const roleMeta = {
    customer: {
      title: customerHeaderCopy.title,
      subtitle: customerHeaderCopy.subtitle,
      icon: User,
    },
    merchant: {
      title: merchantHeaderCopy.title,
      subtitle: merchantHeaderCopy.subtitle,
      icon: Store,
    },
    courier: {
      title: 'تسجيل دخول المندوب',
      subtitle: getCourierAuthHeaderSubtitle(authMode),
      icon: Bike,
    },
  }[role];

  const RoleIcon = roleMeta.icon;
  const showCourierPhoneWarning =
    role === 'courier' && cleanPhoneDigits.length > 0 && !isValidCourierPhone(cleanPhoneDigits);
  const showCustomerPhoneWarning =
    role === 'customer' && cleanPhoneDigits.length > 0 && !isValidCustomerPhone(cleanPhoneDigits);
  const showMerchantPhoneWarning =
    role === 'merchant' && cleanPhoneDigits.length > 0 && !isValidMerchantPhone(cleanPhoneDigits);
  const cleanBackupDigits = normalizeDigits(backupPhone);
  const showBackupPhoneWarning =
    role === 'customer' &&
    cleanBackupDigits.length > 0 &&
    !isValidCustomerPhone(cleanBackupDigits);

  return (
    <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#0B1120] flex flex-col justify-center items-center p-4 sm:p-6 transition-colors">
      <div
        className={`${
          authMode === 'register' ? 'max-w-xl' : 'max-w-md'
        } w-full bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden`}
      >
        <div className="bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] text-white px-5 py-4">
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={onBack}
              className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
              <span>رجوع للسوق</span>
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-[#F5D076]">شوملي مول</span>
              <ThemeToggleButton theme={theme} onToggle={onToggleTheme} variant="onBlue" />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white text-[#1D63D8] flex items-center justify-center shrink-0 shadow-xs">
              <RoleIcon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1
                data-testid="auth-header-title"
                className="text-base sm:text-lg font-extrabold leading-tight"
              >
                {roleMeta.title}
              </h1>
              <p
                data-testid="auth-header-subtitle"
                className="text-xs text-blue-50/95 leading-relaxed mt-0.5"
              >
                {roleMeta.subtitle}
              </p>
            </div>
          </div>
        </div>

        {/* Auth Mode Tabs: Unified Iconless Segmented Control for All Portals */}
        <div className="px-5 pt-4 pb-0">
          <div
            role="tablist"
            aria-label="نوع الدخول للحساب"
            data-testid={`${role}-auth-segmented-tabs`}
            className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70"
          >
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'register'}
              data-testid="auth-mode-register"
              onClick={() => {
                setAuthMode('register');
                setError('');
                setPendingReviewMessage('');
                setShowLoginAccessCode(false);
                setShowRegisterAccessCode(false);
              }}
              className={`h-10 rounded-xl text-xs transition-all cursor-pointer ${
                authMode === 'register'
                  ? 'bg-white dark:bg-slate-900 text-[#1D63D8] dark:text-[#60A5FA] font-extrabold shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold'
              }`}
            >
              حساب جديد
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'login'}
              data-testid="auth-mode-login"
              onClick={() => {
                setAuthMode('login');
                setError('');
                setPendingReviewMessage('');
                setShowLoginAccessCode(false);
                setShowRegisterAccessCode(false);
              }}
              className={`h-10 rounded-xl text-xs transition-all cursor-pointer ${
                authMode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-[#1D63D8] dark:text-[#60A5FA] font-extrabold shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold'
              }`}
            >
              تسجيل الدخول
            </button>
          </div>
        </div>

        {authMode === 'login' ? (
          <form
            onSubmit={handleReturningLoginSubmit}
            data-testid={`${role}-login-form`}
            className="p-5 space-y-4"
          >
            {/* Phone Field */}
            <div>
              <label
                htmlFor="login-phone"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                رقم الهاتف
              </label>
              <div className="relative group">
                <Phone
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  aria-hidden="true"
                />
                <input
                  id="login-phone"
                  data-testid="login-phone-input"
                  type="tel"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={11}
                  value={loginPhone}
                  onChange={(e) => {
                    setLoginPhone(e.target.value);
                    setError('');
                    setPendingReviewMessage('');
                  }}
                  placeholder="07XXXXXXXXX"
                  className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm font-mono-num text-right transition-all"
                />
              </div>
              {normalizeDigits(loginPhone).length > 0 &&
                !isValidCustomerPhone(normalizeDigits(loginPhone)) && (
                  <p
                    role="alert"
                    className="mt-1.5 text-xs font-bold text-red-600 dark:text-red-400"
                  >
                    رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً
                  </p>
                )}
            </div>

            {/* Private Access Code Field with Show/Hide Eye Toggle */}
            <div>
              <label
                htmlFor="login-access-code"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                الرمز الخاص
              </label>
              <div className="relative group">
                <Lock
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  aria-hidden="true"
                />
                <input
                  id="login-access-code"
                  data-testid="login-access-code-input"
                  type={showLoginAccessCode ? 'text' : 'password'}
                  dir="ltr"
                  maxLength={16}
                  value={loginAccessCode}
                  onChange={(e) => {
                    setLoginAccessCode(
                      normalizeAccessCode(e.target.value)
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 16)
                    );
                    setError('');
                    setPendingReviewMessage('');
                  }}
                  placeholder="••••••••"
                  className="w-full h-11 pr-10 pl-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm font-mono-num tracking-wider text-right transition-all"
                />
                <button
                  type="button"
                  data-testid="toggle-login-access-code-visibility"
                  onClick={() => setShowLoginAccessCode((prev) => !prev)}
                  aria-label={showLoginAccessCode ? 'إخفاء الرمز الخاص' : 'إظهار الرمز الخاص'}
                  aria-pressed={showLoginAccessCode}
                  className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {showLoginAccessCode ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="mt-2 flex items-center justify-start">
                <button
                  type="button"
                  data-testid="forgot-access-code-btn"
                  onClick={() => setShowAdminSupportModal(true)}
                  className="text-xs font-bold text-[#1D63D8] dark:text-[#60A5FA] hover:text-[#083B9C] dark:hover:text-[#93C5FD] hover:underline underline-offset-4 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {role === 'customer'
                      ? 'نسيت الرمز الخاص؟ تواصل مع الدعم'
                      : 'نسيت الرمز الخاص؟ تواصل مع الإدارة'}
                  </span>
                </button>
              </div>
            </div>

            {pendingReviewMessage && (
              <div
                role="status"
                data-testid={
                  role === 'courier'
                    ? 'courier-pending-confirmation'
                    : 'merchant-pending-confirmation'
                }
                className="rounded-2xl border-2 border-[#C99535] bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] text-white p-4 space-y-1.5 shadow-sm"
              >
                <div className="flex items-center gap-2 font-extrabold text-sm text-[#F5D076]">
                  <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>طلبك قيد المراجعة</span>
                </div>
                <p className="text-xs sm:text-sm font-bold leading-relaxed">
                  {pendingReviewMessage}
                </p>
              </div>
            )}

            {error && (
              <p
                role="alert"
                data-testid="auth-form-error"
                className="text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              data-testid="login-with-code-submit"
              disabled={
                loginSubmitting ||
                !isValidCustomerPhone(normalizeDigits(loginPhone)) ||
                !isValidAccessCode(loginAccessCode)
              }
              className={`w-full h-12 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all ${
                loginSubmitting ||
                !isValidCustomerPhone(normalizeDigits(loginPhone)) ||
                !isValidAccessCode(loginAccessCode)
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300/80 dark:border-slate-700 cursor-not-allowed'
                  : 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 active:scale-[0.99] text-white shadow-md shadow-blue-600/20 cursor-pointer'
              }`}
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{loginSubmitting ? 'جاري التحقق من الحساب...' : 'تسجيل الدخول'}</span>
            </button>
          </form>
        ) : role === 'courier' ? (
          <form onSubmit={handleSubmit} data-testid="courier-registration-form" className="p-4 sm:p-6 space-y-4">
            {/* Section 1: المعلومات الأساسية */}
            <section
              aria-labelledby="courier-section-basic"
              className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3.5"
            >
              <h2
                id="courier-section-basic"
                className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
              >
                <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                  1
                </span>
                <span>المعلومات الأساسية</span>
              </h2>

              {/* Phone Field */}
              <div>
                <label
                  htmlFor="auth-phone"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  رقم الهاتف العراقي
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <Phone
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-phone"
                    type="tel"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={11}
                    value={phone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    placeholder="07XXXXXXXXX"
                    aria-invalid={Boolean(duplicatePhoneError || showCourierPhoneWarning)}
                    className={`w-full h-11 pr-10 pl-3 rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-4 text-sm font-mono-num text-right transition-all ${
                      duplicatePhoneError
                        ? 'border-red-500 dark:border-red-500 focus:border-red-500 focus:ring-red-500/15'
                        : 'border-slate-200 dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15'
                    }`}
                  />
                </div>
                {showCourierPhoneWarning && (
                  <p className="mt-1.5 text-xs font-bold text-amber-700 dark:text-[#F5D076]">
                    يجب أن يبدأ الرقم بـ 07 ويتكون من 11 رقماً ({cleanPhoneDigits.length}/11)
                  </p>
                )}
                {duplicatePhoneError && (
                  <div
                    role="alert"
                    data-testid="duplicate-phone-error"
                    className="mt-2 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-xs font-bold text-red-700 dark:text-red-300 space-y-1.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="leading-relaxed">{duplicatePhoneError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSwitchToLoginWithCurrentPhone}
                      className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-red-700 dark:text-red-200 underline underline-offset-4 hover:text-red-900 dark:hover:text-white cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>تسجيل الدخول بحسابك</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Full Name Field */}
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  الاسم الكامل
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <User
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setPendingReviewMessage('');
                    }}
                    placeholder="مثال: علي كريم الجبوري"
                    className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                  />
                </div>
              </div>

              {/* Account Private Access Code */}
              <div data-testid="auth-access-code-card" className="space-y-2 pt-0.5">
                <label
                  htmlFor="auth-access-code"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  الرمز الخاص بالحساب
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <KeyRound
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-access-code"
                    data-testid="auth-access-code-input"
                    type="text"
                    dir="ltr"
                    maxLength={16}
                    value={accessCode}
                    onChange={(e) => {
                      setAccessCode(
                        normalizeAccessCode(e.target.value)
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 16)
                      );
                      setError('');
                    }}
                    placeholder="SH48K9M2"
                    className={`w-full h-11 pr-10 pl-3 rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-4 text-sm font-mono-num tracking-wider text-right transition-all ${
                      accessCode.length > 0 && !newCodeValidation.ok
                        ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-500/15'
                        : newCodeValidation.ok
                          ? 'border-emerald-500 dark:border-emerald-500 focus:border-emerald-600 focus:ring-emerald-500/15'
                          : 'border-slate-200 dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15'
                    }`}
                  />
                </div>

                {/* Clean inline requirement checklist */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      newCodeValidation.hasMinLength
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${
                        newCodeValidation.hasMinLength ? 'opacity-100' : 'opacity-30'
                      }`}
                      aria-hidden="true"
                    />
                    <span>8 خانات على الأقل</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      newCodeValidation.hasLetter
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${
                        newCodeValidation.hasLetter ? 'opacity-100' : 'opacity-30'
                      }`}
                      aria-hidden="true"
                    />
                    <span>حروف إنجليزية</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      newCodeValidation.hasDigit
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${
                        newCodeValidation.hasDigit ? 'opacity-100' : 'opacity-30'
                      }`}
                      aria-hidden="true"
                    />
                    <span>أرقام</span>
                  </span>
                </div>

                {accessCode.length > 0 && !newCodeValidation.ok && (
                  <p
                    role="alert"
                    data-testid="weak-access-code-alert"
                    className="text-xs font-bold text-red-600 dark:text-red-400"
                  >
                    {newCodeValidation.error}
                  </p>
                )}

                {newCodeValidation.ok && (
                  <p
                    role="status"
                    data-testid="strong-access-code-badge"
                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>رمز قوي ومقبول</span>
                  </p>
                )}
              </div>

              {matchedNotice && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2"
                >
                  <CheckCircle2
                    className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{matchedNotice}</span>
                </div>
              )}
            </section>

            {/* Section 2: بيانات المركبة */}
            <section
              aria-labelledby="courier-section-vehicle"
              className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3.5"
            >
              <h2
                id="courier-section-vehicle"
                className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
              >
                <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                  2
                </span>
                <span>بيانات المركبة</span>
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Vehicle Type Dropdown */}
                <div>
                  <label
                    htmlFor="auth-vehicle"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    نوع المركبة / الدراجة
                    <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                  </label>
                  <div className="relative group">
                    {vehicleInfo === 'سيارة' ? (
                      <Car
                        className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                        aria-hidden="true"
                      />
                    ) : (
                      <Bike
                        className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                        aria-hidden="true"
                      />
                    )}
                    <select
                      id="auth-vehicle"
                      value={vehicleInfo}
                      onChange={(e) => setVehicleInfo(e.target.value)}
                      className="w-full h-11 pr-10 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm appearance-none cursor-pointer transition-all"
                    >
                      <option value="">اختر نوع المركبة / الدراجة</option>
                      {COURIER_VEHICLE_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                {/* Plate Number */}
                <div>
                  <label
                    htmlFor="auth-plate-number"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {vehicleInfo === 'سيارة' ? (
                      <>
                        <span>رقم لوحة المركبة</span>
                        <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                      </>
                    ) : (
                      <>
                        <span>رقم الدراجة / لوحة المركبة</span>{' '}
                        <span className="text-slate-400 dark:text-slate-500 font-medium">
                          (اختياري)
                        </span>
                      </>
                    )}
                  </label>
                  <div className="relative group">
                    <Hash
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-plate-number"
                      type="text"
                      value={plateNumber}
                      onChange={(e) => setPlateNumber(e.target.value)}
                      placeholder="مثال: بابل 12345"
                      className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Section 3: العنوان والموقع */}
            <section
              aria-labelledby="courier-section-location"
              className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3"
            >
              <h2
                id="courier-section-location"
                className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
              >
                <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                  3
                </span>
                <span>العنوان والموقع</span>
              </h2>

              <div className="space-y-2.5">
                <div>
                  <label
                    htmlFor="auth-courier-residence"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    المنطقة / الحي (السكن)
                    <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                  </label>
                  <div className="relative group">
                    <MapPin
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-courier-residence"
                      data-testid="courier-residence-input"
                      type="text"
                      value={residenceAddress}
                      onChange={(e) => {
                        setResidenceAddress(e.target.value);
                        setLocationNotice('');
                      }}
                      placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
                      className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                    />
                  </div>
                </div>

                <LocateMeButton onLocated={handleLocated} variant="compact" fullWidth />

                {locationNotice && (
                  <p
                    role="status"
                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{locationNotice}</span>
                  </p>
                )}
              </div>
            </section>

            {/* Section 4: المستمسكات الرسمية */}
            <section
              aria-labelledby="courier-section-docs"
              className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="courier-section-docs"
                    className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
                  >
                    <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                      4
                    </span>
                    <span>
                      المستمسكات الرسمية
                      <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                    </span>
                  </h2>

                  <span
                    data-testid="courier-docs-counter"
                    className={`text-xs font-extrabold font-mono-num whitespace-nowrap ${
                      courierDocsProgress.isComplete
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {courierDocsProgress.completed} / {courierDocsProgress.total} صور مكتملة
                  </span>
                </div>

                {/* Single concise guidance note */}
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  يرجى إرفاق صور واضحة وبإضاءة جيدة
                </p>

                {/* 4-segment completion progress indicator */}
                <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                  {[0, 1, 2, 3].map((stepIndex) => (
                    <div
                      key={stepIndex}
                      className={`h-1 rounded-full transition-colors duration-200 ${
                        stepIndex < courierDocsProgress.completed
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <CourierDocumentCaptureCard
                  id="auth-id-front"
                  testId="capture-id-front"
                  label="وجه الهوية"
                  variant="compact"
                  value={nationalIdFrontImage}
                  onChange={setNationalIdFrontImage}
                />

                <CourierDocumentCaptureCard
                  id="auth-id-back"
                  testId="capture-id-back"
                  label="ظهر الهوية"
                  variant="compact"
                  value={nationalIdBackImage}
                  onChange={setNationalIdBackImage}
                />

                <CourierDocumentCaptureCard
                  id="auth-residence-card"
                  testId="capture-residence-card"
                  label="وجه بطاقة السكن"
                  variant="compact"
                  value={residenceCardImage}
                  onChange={setResidenceCardImage}
                />

                <CourierDocumentCaptureCard
                  id="auth-residence-card-back"
                  testId="capture-residence-card-back"
                  label="ظهر بطاقة السكن"
                  variant="compact"
                  value={residenceCardBackImage}
                  onChange={setResidenceCardBackImage}
                />
              </div>
            </section>

            {/* Clean Alert / Info Banner: نظام تصفية حسابات المندوب */}
            <div
              data-testid="auth-courier-daily-settlement"
              className="rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/55 dark:bg-blue-950/30 p-3.5 flex items-start gap-3"
            >
              <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-blue-200/70 dark:border-blue-800/70 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-extrabold text-slate-900 dark:text-white">
                    نظام تصفية حسابات المندوب
                  </span>
                  <span className="font-bold text-[#1D63D8] dark:text-[#60A5FA]">
                    تصفية يومية فقط
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  تتم تصفية حسابات المناديب بشكل يومي فقط في نهاية كل يوم (كل 24 ساعة).
                </p>
              </div>
            </div>

            {/* Single-line Privacy Policy Consent with Inline Interactive Link */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 px-3.5 py-3 flex items-center gap-2.5">
              <input
                id="auth-privacy-policy"
                data-testid="auth-privacy-checkbox"
                type="checkbox"
                checked={agreedPrivacyPolicy}
                onChange={(e) => setAgreedPrivacyPolicy(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#1D63D8] focus:ring-[#1D63D8] cursor-pointer shrink-0"
              />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
                <label htmlFor="auth-privacy-policy" className="cursor-pointer select-none">
                  أوافق على{' '}
                </label>
                <button
                  type="button"
                  data-testid="auth-open-privacy-link"
                  onClick={onOpenPrivacyPolicy}
                  className="text-[#1D63D8] dark:text-[#60A5FA] font-extrabold underline decoration-[#1D63D8]/40 underline-offset-4 hover:text-[#083B9C] dark:hover:text-[#93C5FD] cursor-pointer transition-colors"
                >
                  سياسة الخصوصية وشروط التطبيق
                </button>
                <span className="text-red-500 mr-1" aria-hidden="true">*</span>
              </p>
            </div>

            {error && (
              <p
                role="alert"
                data-testid="auth-form-error"
                className="text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3"
              >
                {error}
              </p>
            )}

            {pendingReviewMessage && (
              <div
                role="status"
                data-testid="courier-pending-confirmation"
                className="rounded-2xl border-2 border-[#C99535] bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] text-white p-4 space-y-1.5 shadow-sm"
              >
                <div className="flex items-center gap-2 font-extrabold text-sm text-[#F5D076]">
                  <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>تم استلام طلبك</span>
                </div>
                <p className="text-xs sm:text-sm font-bold leading-relaxed">
                  {pendingReviewMessage}
                </p>
              </div>
            )}

            <button
              type="submit"
              data-testid="auth-submit-btn"
              disabled={
                Boolean(pendingReviewMessage) ||
                Boolean(duplicatePhoneError) ||
                registerSubmitting ||
                !newCodeValidation.ok ||
                !courierValidation.ok
              }
              className={`w-full h-12 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all ${
                Boolean(pendingReviewMessage) ||
                Boolean(duplicatePhoneError) ||
                registerSubmitting ||
                !newCodeValidation.ok ||
                !courierValidation.ok
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300/80 dark:border-slate-700 cursor-not-allowed'
                  : 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 active:scale-[0.99] text-white shadow-md shadow-blue-600/20 cursor-pointer'
              }`}
            >
              <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{registerSubmitting ? 'جارٍ التحقق من رقم الهاتف...' : 'إرسال طلب التسجيل'}</span>
            </button>
          </form>
        ) : role === 'merchant' ? (
          <form
            onSubmit={handleSubmit}
            data-testid="merchant-registration-form"
            className="p-4 sm:p-6 space-y-4"
          >
            {/* Section 1: بيانات الدخول */}
            <section
              aria-labelledby="merchant-section-login"
              className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3.5"
            >
              <h2
                id="merchant-section-login"
                className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
              >
                <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                  1
                </span>
                <span>بيانات الدخول</span>
              </h2>

              {/* Phone Field */}
              <div>
                <label
                  htmlFor="auth-phone"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  رقم الهاتف العراقي
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <Phone
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-phone"
                    type="tel"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={11}
                    value={phone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    placeholder="07XXXXXXXXX"
                    aria-invalid={Boolean(duplicatePhoneError || showMerchantPhoneWarning)}
                    className={`w-full h-11 pr-10 pl-3 rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-4 text-sm font-mono-num text-right transition-all ${
                      duplicatePhoneError
                        ? 'border-red-500 dark:border-red-500 focus:border-red-500 focus:ring-red-500/15'
                        : 'border-slate-200 dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15'
                    }`}
                  />
                </div>
                {showMerchantPhoneWarning && (
                  <p
                    role="alert"
                    data-testid="phone-validation-error"
                    className="mt-1.5 text-xs font-bold text-red-600 dark:text-red-400"
                  >
                    رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً
                  </p>
                )}
                {duplicatePhoneError && (
                  <div
                    role="alert"
                    data-testid="duplicate-phone-error"
                    className="mt-2 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-xs font-bold text-red-700 dark:text-red-300 space-y-1.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="leading-relaxed">{duplicatePhoneError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSwitchToLoginWithCurrentPhone}
                      className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-red-700 dark:text-red-200 underline underline-offset-4 hover:text-red-900 dark:hover:text-white cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>تسجيل الدخول بحسابك</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Account Private Access Code (Clean Input with Lock + Eye Toggle + Inline Checklist) */}
              <div data-testid="auth-access-code-card" className="space-y-2 pt-0.5">
                <label
                  htmlFor="auth-access-code"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  الرمز الخاص بالحساب
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <Lock
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-access-code"
                    data-testid="auth-access-code-input"
                    type={showRegisterAccessCode ? 'text' : 'password'}
                    dir="ltr"
                    maxLength={16}
                    value={accessCode}
                    onChange={(e) => {
                      setAccessCode(
                        normalizeAccessCode(e.target.value)
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 16)
                      );
                      setError('');
                    }}
                    placeholder="SH48K9M2"
                    className={`w-full h-11 pr-10 pl-11 rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-4 text-sm font-mono-num tracking-wider text-right transition-all ${
                      accessCode.length > 0 && !newCodeValidation.ok
                        ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-500/15'
                        : newCodeValidation.ok
                          ? 'border-emerald-500 dark:border-emerald-500 focus:border-emerald-600 focus:ring-emerald-500/15'
                          : 'border-slate-200 dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15'
                    }`}
                  />
                  <button
                    type="button"
                    data-testid="toggle-register-access-code-visibility"
                    onClick={() => setShowRegisterAccessCode((prev) => !prev)}
                    aria-label={showRegisterAccessCode ? 'إخفاء الرمز الخاص' : 'إظهار الرمز الخاص'}
                    aria-pressed={showRegisterAccessCode}
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {showRegisterAccessCode ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Compact inline requirement indicators */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                  <span
                    className={`inline-flex items-center gap-1 transition-colors ${
                      newCodeValidation.hasMinLength
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${
                        newCodeValidation.hasMinLength ? 'opacity-100' : 'opacity-30'
                      }`}
                      aria-hidden="true"
                    />
                    <span>8 خانات على الأقل</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 transition-colors ${
                      newCodeValidation.hasLetter
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${
                        newCodeValidation.hasLetter ? 'opacity-100' : 'opacity-30'
                      }`}
                      aria-hidden="true"
                    />
                    <span>حروف إنجليزية</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 transition-colors ${
                      newCodeValidation.hasDigit
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${
                        newCodeValidation.hasDigit ? 'opacity-100' : 'opacity-30'
                      }`}
                      aria-hidden="true"
                    />
                    <span>أرقام</span>
                  </span>
                </div>

                {accessCode.length > 0 && !newCodeValidation.ok && (
                  <p
                    role="alert"
                    data-testid="weak-access-code-alert"
                    className="text-xs font-bold text-red-600 dark:text-red-400"
                  >
                    {newCodeValidation.error}
                  </p>
                )}

                {newCodeValidation.ok && (
                  <p
                    role="status"
                    data-testid="strong-access-code-badge"
                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>رمز قوي ومقبول</span>
                  </p>
                )}
              </div>

              {matchedNotice && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2"
                >
                  <CheckCircle2
                    className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{matchedNotice}</span>
                </div>
              )}
            </section>

            {/* Section 2: معلومات المتجر والموقع */}
            <section
              aria-labelledby="merchant-section-store"
              className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3.5"
            >
              <h2
                id="merchant-section-store"
                className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
              >
                <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                  2
                </span>
                <span>معلومات المتجر والموقع</span>
              </h2>

              {/* Store Name */}
              <div>
                <label
                  htmlFor="auth-store-name"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  اسم المتجر / المحل
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <Store
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-store-name"
                    type="text"
                    value={storeName}
                    onChange={(e) => {
                      setStoreName(e.target.value);
                      setError('');
                      setPendingReviewMessage('');
                    }}
                    placeholder="مثال: أسواق النخيل بالشوملي"
                    className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                  />
                </div>
                {duplicateStoreNameDetected && (
                  <p
                    role="alert"
                    data-testid="duplicate-store-error"
                    className="mt-1.5 text-xs font-bold text-red-600 dark:text-red-400"
                  >
                    اسم المتجر مستخدم مسبقاً، يرجى اختيار اسم آخر غير مكرر
                  </p>
                )}
              </div>

              {/* Owner Name */}
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  اسم صاحب المحل
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <User
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setPendingReviewMessage('');
                    }}
                    placeholder="مثال: ابو علي الخفاجي"
                    className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                  />
                </div>
              </div>

              {/* Store Type + Internal Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="auth-store-type"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    نوع المتجر
                    <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                  </label>
                  <div className="relative group">
                    <Tag
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                      aria-hidden="true"
                    />
                    <select
                      id="auth-store-type"
                      value={storeType}
                      onChange={(e) => {
                        const nextType = e.target.value;
                        setStoreType(nextType);
                        const inferred = inferCategoryFromStoreType(nextType);
                        if (inferred) {
                          setCategory(inferred);
                        }
                      }}
                      className="w-full h-11 pr-10 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm appearance-none cursor-pointer transition-all"
                    >
                      <option value="">اختر نوع المتجر</option>
                      {MERCHANT_STORE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-category"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    قسم المتجر
                    <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                  </label>
                  <div className="relative group">
                    <LayoutGrid
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                      aria-hidden="true"
                    />
                    <select
                      id="auth-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as Exclude<CategoryId, 'all'>)}
                      className="w-full h-11 pr-10 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm appearance-none cursor-pointer transition-all"
                    >
                      {CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </div>

              {/* Short Description */}
              <div>
                <label
                  htmlFor="auth-store-bio"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  وصف مختصر للمتجر
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <FileText
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-3 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <textarea
                    id="auth-store-bio"
                    rows={2}
                    maxLength={140}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="مثال: خضرة طازجة يومياً، توصيل سريع داخل الشوملي"
                    className="w-full pr-10 pl-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm resize-none leading-snug transition-all"
                  />
                </div>
              </div>

              {/* Store Logo / Shop Photo Upload */}
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    شعار المتجر / صورة المحل{' '}
                    <span className="text-slate-400 dark:text-slate-500 font-medium">
                      (اختياري)
                    </span>
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    {storeLogo ? 'تم رفع الصورة' : 'شعار افتراضي'}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-20 h-14 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0">
                    <img
                      src={storeLogo || defaultStoreLogoUrl}
                      alt={storeName.trim() || 'شعار المتجر الافتراضي'}
                      data-testid="merchant-logo-preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
                    <input
                      ref={logoFileInputRef}
                      id="auth-store-logo"
                      type="file"
                      accept="image/*"
                      onChange={handleStoreLogoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => logoFileInputRef.current?.click()}
                      className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-950/60 text-slate-700 hover:text-[#1D63D8] dark:text-slate-200 dark:hover:text-[#60A5FA] border border-slate-200/80 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{storeLogo ? 'تغيير الصورة' : 'رفع صورة الشعار'}</span>
                    </button>
                    {storeLogo && (
                      <button
                        type="button"
                        onClick={() => setStoreLogo('')}
                        className="h-9 px-2.5 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-300 border border-red-200/80 dark:border-red-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>إزالة</span>
                      </button>
                    )}
                    <p className="w-full text-[11px] text-slate-400 dark:text-slate-500">
                      إذا لم ترفع صورة، سيظهر الشعار الافتراضي باسم متجرك تلقائياً.
                    </p>
                  </div>
                </div>
              </div>

              {/* Store Address + Locate Me */}
              <div className="space-y-2.5">
                <div>
                  <label
                    htmlFor="auth-address"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    المنطقة / الحي
                    <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                  </label>
                  <div className="relative group">
                    <MapPin
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-address"
                      data-testid="merchant-register-address-input"
                      type="text"
                      value={address}
                      onChange={(e) => {
                        setAddress(e.target.value);
                        setDetectedCoords(undefined);
                        setLocationNotice('');
                      }}
                      placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
                      className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                    />
                  </div>
                </div>

                <ShomaliLocationPickerMap
                  value={detectedCoords}
                  onChange={(_coords, resolved) => handleLocated(resolved)}
                  pinLabel={storeName.trim() || 'موقع المتجر'}
                  gpsButtonLabel="تحديد موقع المتجر (GPS)"
                  helperText="حدد موقع متجرك على خريطة الشوملي (أو فعّل القمر الصناعي لتحديد المحل بدقة)."
                  heightClass="h-52"
                  testIdPrefix="merchant-register-location"
                />

                {locationNotice && (
                  <p
                    role="status"
                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{locationNotice}</span>
                  </p>
                )}
              </div>
            </section>

            {/* Section 3: نظام التصفية والموافقات */}
            <section
              aria-labelledby="merchant-section-settlement"
              className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3.5"
            >
              <h2
                id="merchant-section-settlement"
                className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
              >
                <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                  3
                </span>
                <span>نظام التصفية والموافقات</span>
              </h2>

              {/* Merchant Financial Plan Selector (Monthly Subscription vs Per-Order Commission) */}
              <MerchantBillingPlanSelector
                value={billingPlan}
                onChange={setBillingPlan}
                category={category}
                storeType={storeType}
                testIdPrefix="auth-merchant-billing-plan"
              />

              {/* Independent Settlement Cycle Selector */}
              <div
                data-testid="merchant-settlement-selector-card"
                className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 p-3.5 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <Wallet
                    className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    نظام تصفية الحسابات
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label="اختيار نظام تصفية الحسابات للتاجر"
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70"
                >
                  {SETTLEMENT_CYCLE_OPTIONS.map((opt) => {
                    const selected = settlementCycle === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`auth-merchant-cycle-${opt}`}
                        onClick={() => setSettlementCycle(opt)}
                        className={`h-9 rounded-lg text-xs transition-all cursor-pointer ${
                          selected
                            ? 'bg-white dark:bg-slate-900 text-[#1D63D8] dark:text-[#60A5FA] font-extrabold shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold'
                        }`}
                      >
                        {SETTLEMENT_CYCLE_LABELS[opt]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Unified Calm Agreements Card (Inline Clickable Links) */}
              <div
                data-testid="merchant-agreements-card"
                className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 divide-y divide-slate-100 dark:divide-slate-800"
              >
                {/* Commission Terms */}
                <div className="px-3 py-3 flex items-start gap-2.5">
                  <input
                    id="auth-merchant-commission-terms"
                    type="checkbox"
                    checked={agreedCommissionTerms}
                    onChange={(e) => setAgreedCommissionTerms(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#1D63D8] focus:ring-[#1D63D8] cursor-pointer shrink-0"
                  />
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
                    <label
                      htmlFor="auth-merchant-commission-terms"
                      className="cursor-pointer select-none"
                    >
                      أوافق على{' '}
                    </label>
                    <button
                      type="button"
                      data-testid="merchant-open-commission-link"
                      onClick={() => setShowCommissionModal(true)}
                      className="inline text-right text-[#1D63D8] dark:text-[#60A5FA] font-extrabold underline decoration-[#1D63D8]/40 underline-offset-4 hover:text-[#083B9C] dark:hover:text-[#93C5FD] cursor-pointer transition-colors"
                    >
                      عمولة التطبيق وأجور التوصيل
                    </button>
                    <span className="text-red-500 mr-0.5 whitespace-nowrap" aria-hidden="true">
                      *
                    </span>
                  </p>
                </div>

                {/* Settlement Terms */}
                <label
                  htmlFor="auth-merchant-settlement-terms"
                  className="px-3 py-3 flex items-start gap-2.5 cursor-pointer select-none"
                >
                  <input
                    id="auth-merchant-settlement-terms"
                    type="checkbox"
                    checked={agreedSettlementTerms}
                    onChange={(e) => setAgreedSettlementTerms(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#1D63D8] focus:ring-[#1D63D8] cursor-pointer shrink-0"
                  />
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
                    {getMerchantSettlementCheckboxLabel(settlementCycle)}
                    <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                  </span>
                </label>

                {/* Privacy Policy Terms */}
                <div className="px-3 py-3 flex items-start gap-2.5">
                  <input
                    id="auth-privacy-policy"
                    data-testid="auth-privacy-checkbox"
                    type="checkbox"
                    checked={agreedPrivacyPolicy}
                    onChange={(e) => setAgreedPrivacyPolicy(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#1D63D8] focus:ring-[#1D63D8] cursor-pointer shrink-0"
                  />
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
                    <label htmlFor="auth-privacy-policy" className="cursor-pointer select-none">
                      أوافق على{' '}
                    </label>
                    <button
                      type="button"
                      data-testid="auth-open-privacy-link"
                      onClick={onOpenPrivacyPolicy}
                      className="inline text-right text-[#1D63D8] dark:text-[#60A5FA] font-extrabold underline decoration-[#1D63D8]/40 underline-offset-4 hover:text-[#083B9C] dark:hover:text-[#93C5FD] cursor-pointer transition-colors"
                    >
                      سياسة الخصوصية وشروط التطبيق
                    </button>
                    <span className="text-red-500 mr-0.5 whitespace-nowrap" aria-hidden="true">
                      *
                    </span>
                  </p>
                </div>
              </div>
            </section>

            {error && (
              <p
                role="alert"
                data-testid="auth-form-error"
                className="text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3"
              >
                {error}
              </p>
            )}

            {autoApprovedMerchant && (
              <div
                role="status"
                data-testid="merchant-auto-approved-confirmation"
                className="rounded-2xl border-2 border-emerald-400/80 bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-900 text-white p-4 sm:p-5 space-y-3.5 shadow-lg"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-6 h-6 text-emerald-200 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-extrabold text-sm sm:text-base text-white">
                      {autoApprovedMerchant.message}
                    </h3>
                    <p className="text-xs text-emerald-100/90 leading-relaxed">
                      احتفظ برمز الدخول السري أدناه لاستخدامه مع رقم هاتفك ({autoApprovedMerchant.phone}) عند الدخول لمتجر «{autoApprovedMerchant.storeName}».
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-black/25 border border-white/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold text-emerald-100/85">
                      رمز الدخول السري لمتجرك
                    </p>
                    <p
                      data-testid="merchant-auto-approved-code"
                      dir="ltr"
                      className="text-base sm:text-lg font-black font-mono-num tracking-widest text-[#F5D076]"
                    >
                      {autoApprovedMerchant.accessCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="merchant-auto-approved-copy-code-btn"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(autoApprovedMerchant.accessCode);
                        setCopiedAutoCode(true);
                        window.setTimeout(() => setCopiedAutoCode(false), 2200);
                      } catch {
                        // Clipboard unavailable in restricted iframe
                      }
                    }}
                    className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedAutoCode ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-200" aria-hidden="true" />
                        <span>تم النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>نسخ الرمز</span>
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="merchant-auto-approved-enter-btn"
                  disabled={enteringAutoStore}
                  onClick={async () => {
                    setEnteringAutoStore(true);
                    setError('');
                    try {
                      const loginRes = await onLoginMerchantWithCode(
                        autoApprovedMerchant.phone,
                        autoApprovedMerchant.accessCode
                      );
                      if (!loginRes.ok) {
                        setError(
                          loginRes.error ?? 'تعذر الدخول المباشر، يرجى تسجيل الدخول برقم الهاتف والرمز'
                        );
                      }
                    } finally {
                      setEnteringAutoStore(false);
                    }
                  }}
                  className="w-full h-11 rounded-xl bg-white hover:bg-emerald-50 text-emerald-900 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-colors disabled:opacity-70"
                >
                  <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {enteringAutoStore ? 'جارٍ فتح لوحة المتجر...' : 'الدخول الآن إلى لوحة متجرك'}
                  </span>
                </button>
              </div>
            )}

            {pendingReviewMessage && (
              <div
                role="status"
                data-testid="merchant-pending-confirmation"
                className="rounded-2xl border-2 border-[#C99535] bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] text-white p-4 space-y-1.5 shadow-sm"
              >
                <div className="flex items-center gap-2 font-extrabold text-sm text-[#F5D076]">
                  <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>تم استلام طلبك</span>
                </div>
                <p className="text-xs sm:text-sm font-bold leading-relaxed">
                  {pendingReviewMessage}
                </p>
              </div>
            )}

            <button
              type="submit"
              data-testid="auth-submit-btn"
              disabled={
                Boolean(autoApprovedMerchant) ||
                Boolean(pendingReviewMessage) ||
                Boolean(duplicatePhoneError) ||
                registerSubmitting ||
                !newCodeValidation.ok ||
                !merchantValidation.ok
              }
              className={`w-full h-12 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all ${
                Boolean(autoApprovedMerchant) ||
                Boolean(pendingReviewMessage) ||
                Boolean(duplicatePhoneError) ||
                registerSubmitting ||
                !newCodeValidation.ok ||
                !merchantValidation.ok
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300/80 dark:border-slate-700 cursor-not-allowed'
                  : 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 active:scale-[0.99] text-white shadow-md shadow-blue-600/20 cursor-pointer'
              }`}
            >
              <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{registerSubmitting ? 'جارٍ التحقق من رقم الهاتف...' : 'إرسال طلب التسجيل'}</span>
            </button>
          </form>
        ) : (
        <form
          onSubmit={handleSubmit}
          data-testid="customer-registration-form"
          className="p-4 sm:p-6 space-y-4"
        >
          {/* Section 1: بيانات الحساب */}
          <section
            aria-labelledby="customer-section-account"
            className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3.5"
          >
            <h2
              id="customer-section-account"
              className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
            >
              <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                1
              </span>
              <span>بيانات الحساب</span>
            </h2>

            {/* Phone Field */}
            <div>
              <label
                htmlFor="auth-phone"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                رقم الهاتف العراقي
                <span className="text-red-500 mr-1" aria-hidden="true">*</span>
              </label>
              <div className="relative group">
                <Phone
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  aria-hidden="true"
                />
                <input
                  id="auth-phone"
                  type="tel"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={11}
                  value={phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  placeholder="07XXXXXXXXX"
                  aria-invalid={Boolean(duplicatePhoneError || showCustomerPhoneWarning)}
                  className={`w-full h-11 pr-10 pl-3 rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-4 text-sm font-mono-num text-right transition-all ${
                    duplicatePhoneError
                      ? 'border-red-500 dark:border-red-500 focus:border-red-500 focus:ring-red-500/15'
                      : 'border-slate-200 dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15'
                  }`}
                />
              </div>
              {showCustomerPhoneWarning && (
                <p
                  role="alert"
                  data-testid="phone-validation-error"
                  className="mt-1.5 text-xs font-bold text-red-600 dark:text-red-400"
                >
                  رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً
                </p>
              )}
              {duplicatePhoneError && (
                <div
                  role="alert"
                  data-testid="duplicate-phone-error"
                  className="mt-2 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-xs font-bold text-red-700 dark:text-red-300 space-y-1.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="leading-relaxed">{duplicatePhoneError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSwitchToLoginWithCurrentPhone}
                    className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-red-700 dark:text-red-200 underline underline-offset-4 hover:text-red-900 dark:hover:text-white cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>تسجيل الدخول بحسابك</span>
                  </button>
                </div>
              )}
            </div>

            {/* Full Name with User Icon */}
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                الاسم الكامل
                <span className="text-red-500 mr-1" aria-hidden="true">*</span>
              </label>
              <div className="relative group">
                <User
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  aria-hidden="true"
                />
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setPendingReviewMessage('');
                  }}
                  placeholder="أدخل اسمك الكامل"
                  className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                />
              </div>
            </div>

            {/* Account Private Access Code (Clean Input with Lock + Eye Toggle + Compact Checklist) */}
            <div data-testid="auth-access-code-card" className="space-y-2 pt-0.5">
              <label
                htmlFor="auth-access-code"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                الرمز الخاص بالحساب
                <span className="text-red-500 mr-1" aria-hidden="true">*</span>
              </label>
              <div className="relative group">
                <Lock
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  aria-hidden="true"
                />
                <input
                  id="auth-access-code"
                  data-testid="auth-access-code-input"
                  type={showRegisterAccessCode ? 'text' : 'password'}
                  dir="ltr"
                  maxLength={16}
                  value={accessCode}
                  onChange={(e) => {
                    setAccessCode(
                      normalizeAccessCode(e.target.value)
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 16)
                    );
                    setError('');
                  }}
                  placeholder="SH48K9M2"
                  className={`w-full h-11 pr-10 pl-11 rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none text-sm font-mono-num tracking-wider text-right transition-all ${
                    accessCode.length > 0 && !newCodeValidation.ok
                      ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-4 focus:ring-red-500/12'
                      : newCodeValidation.ok
                        ? 'border-emerald-500 dark:border-emerald-500 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-500/12'
                        : 'border-slate-200 dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15'
                  }`}
                />
                <button
                  type="button"
                  data-testid="toggle-register-access-code-visibility"
                  onClick={() => setShowRegisterAccessCode((prev) => !prev)}
                  aria-label={showRegisterAccessCode ? 'إخفاء الرمز الخاص' : 'إظهار الرمز الخاص'}
                  aria-pressed={showRegisterAccessCode}
                  className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {showRegisterAccessCode ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Compact inline requirement indicators */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                <span
                  className={`inline-flex items-center gap-1 transition-colors ${
                    newCodeValidation.hasMinLength
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>8 خانات على الأقل</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 transition-colors ${
                    newCodeValidation.hasLetter
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>حروف إنجليزية</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 transition-colors ${
                    newCodeValidation.hasDigit
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>أرقام</span>
                </span>
              </div>

              {accessCode.length > 0 && !newCodeValidation.ok && (
                <p
                  role="alert"
                  data-testid="weak-access-code-alert"
                  className="text-xs font-bold text-red-600 dark:text-red-400"
                >
                  {newCodeValidation.error}
                </p>
              )}

              {newCodeValidation.ok && (
                <p
                  role="status"
                  data-testid="strong-access-code-badge"
                  className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>رمز قوي ومقبول</span>
                </p>
              )}
            </div>

            {matchedNotice && (
              <div
                role="status"
                className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2"
              >
                <CheckCircle2
                  className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>{matchedNotice}</span>
              </div>
            )}
          </section>

          {/* Section 2: عنوان التوصيل */}
          <section
            aria-labelledby="customer-section-delivery"
            className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-3.5"
          >
            <h2
              id="customer-section-delivery"
              className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2"
            >
              <span className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#1D63D8] dark:text-[#60A5FA] text-[11px] font-black font-mono-num flex items-center justify-center shrink-0">
                2
              </span>
              <span>عنوان التوصيل</span>
            </h2>

            {/* Delivery Address + Locate Me */}
            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="auth-address"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  المنطقة / الحي
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </label>
                <div className="relative group">
                  <MapPin
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-address"
                    data-testid="customer-register-address-input"
                    type="text"
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      setDetectedCoords(undefined);
                      setLocationNotice('');
                    }}
                    placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
                    className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                  />
                </div>
              </div>

              <ShomaliLocationPickerMap
                value={detectedCoords}
                onChange={(_coords, resolved) => handleLocated(resolved)}
                pinLabel="موقع منزلي"
                gpsButtonLabel="تحديد موقعي (GPS)"
                helperText="اضغط «تحديد موقعي (GPS)» أو حدد منزلك على الخريطة (يمكنك التبديل للقمر الصناعي)."
                heightClass="h-52"
                testIdPrefix="customer-register-location"
              />

              {locationNotice && (
                <p
                  role="status"
                  className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{locationNotice}</span>
                </p>
              )}
            </div>

            {/* Street / Branch */}
            <div>
              <label
                htmlFor="auth-street"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                اسم الشارع / الفرع
                <span className="text-red-500 mr-1" aria-hidden="true">*</span>
              </label>
              <div className="relative group">
                <Navigation
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  aria-hidden="true"
                />
                <input
                  id="auth-street"
                  type="text"
                  value={streetName}
                  onChange={(e) => setStreetName(e.target.value)}
                  placeholder="مثال: الشارع العام - فرع المدرسة"
                  className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                />
              </div>
            </div>

            {/* Landmark */}
            <div>
              <label
                htmlFor="auth-landmark"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                علامة مميزة للبيت
                <span className="text-red-500 mr-1" aria-hidden="true">*</span>
              </label>
              <div className="relative group">
                <Home
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  aria-hidden="true"
                />
                <input
                  id="auth-landmark"
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="مثال: يم جامع الحسين، قرب مدرسة الشوملي، بيت ابو سجاد"
                  className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm transition-all"
                />
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                تساعد المندوب للوصول إلى منزلك بسرعة
              </p>
            </div>

            {/* Backup Phone (Optional) */}
            <div>
              <label
                htmlFor="auth-backup-phone"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                رقم ثاني احتياطي{' '}
                <span className="text-slate-400 dark:text-slate-500 font-medium">(اختياري)</span>
              </label>
              <div className="relative group">
                <Phone
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 group-focus-within:text-[#1D63D8] dark:group-focus-within:text-[#60A5FA] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  aria-hidden="true"
                />
                <input
                  id="auth-backup-phone"
                  type="tel"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={11}
                  value={backupPhone}
                  onChange={(e) => {
                    setBackupPhone(e.target.value);
                    setError('');
                  }}
                  placeholder="07XXXXXXXXX"
                  className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-4 focus:ring-[#1D63D8]/12 dark:focus:ring-[#60A5FA]/15 focus:outline-none text-sm font-mono-num text-right transition-all"
                />
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                للمندوب إذا كان الرقم الأول مغلق
              </p>
              {showBackupPhoneWarning && (
                <p role="alert" className="mt-1 text-xs font-bold text-red-600 dark:text-red-400">
                  رقم غير صحيح
                </p>
              )}
            </div>

            {/* Unified Calm Agreements Card */}
            <div
              data-testid="customer-agreements-card"
              className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 divide-y divide-slate-100 dark:divide-slate-800"
            >
              {/* Delivery Terms */}
              <label
                htmlFor="auth-delivery-terms"
                className="px-3 py-3 flex items-start gap-2.5 cursor-pointer select-none"
              >
                <input
                  id="auth-delivery-terms"
                  type="checkbox"
                  checked={agreedDeliveryTerms}
                  onChange={(e) => setAgreedDeliveryTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#1D63D8] focus:ring-[#1D63D8] cursor-pointer shrink-0"
                />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
                  {CUSTOMER_DELIVERY_TERMS_LABEL}
                  <span className="text-red-500 mr-1" aria-hidden="true">*</span>
                </span>
              </label>

              {/* Privacy Policy Terms with Inline Link */}
              <div className="px-3 py-3 flex items-start gap-2.5">
                <input
                  id="auth-privacy-policy"
                  data-testid="auth-privacy-checkbox"
                  type="checkbox"
                  checked={agreedPrivacyPolicy}
                  onChange={(e) => setAgreedPrivacyPolicy(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#1D63D8] focus:ring-[#1D63D8] cursor-pointer shrink-0"
                />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
                  <label htmlFor="auth-privacy-policy" className="cursor-pointer select-none">
                    أوافق على{' '}
                  </label>
                  <button
                    type="button"
                    data-testid="auth-open-privacy-link"
                    onClick={onOpenPrivacyPolicy}
                    className="inline text-right text-[#1D63D8] dark:text-[#60A5FA] font-extrabold underline decoration-[#1D63D8]/40 underline-offset-4 hover:text-[#083B9C] dark:hover:text-[#93C5FD] cursor-pointer transition-colors"
                  >
                    سياسة الخصوصية وشروط التطبيق
                  </button>
                  <span className="text-red-500 mr-0.5 whitespace-nowrap" aria-hidden="true">
                    *
                  </span>
                </p>
              </div>
            </div>
          </section>

          {error && (
            <p
              role="alert"
              data-testid="auth-form-error"
              className="text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            data-testid="auth-submit-btn"
            disabled={
              Boolean(pendingReviewMessage) ||
              Boolean(duplicatePhoneError) ||
              registerSubmitting ||
              !newCodeValidation.ok ||
              !customerValidation.ok
            }
            className={`w-full h-12 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all ${
              Boolean(pendingReviewMessage) ||
              Boolean(duplicatePhoneError) ||
              registerSubmitting ||
              !newCodeValidation.ok ||
              !customerValidation.ok
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300/80 dark:border-slate-700 cursor-not-allowed'
                : 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 active:scale-[0.99] text-white shadow-md shadow-blue-600/20 cursor-pointer'
            }`}
          >
            <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{registerSubmitting ? 'جارٍ التحقق من رقم الهاتف...' : 'إنشاء الحساب والمتابعة'}</span>
          </button>
        </form>
        )}
      </div>

      {/* Commission & Delivery Fee Modal */}
      {showCommissionModal && (
        <FullScreenModal
          onClose={() => setShowCommissionModal(false)}
          ariaLabelledBy="commission-modal-title"
          testId="commission-modal"
          maxWidthClass="sm:max-w-md"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] text-white px-4 py-4 sm:px-5 flex items-center justify-between gap-3">
                <h2 id="commission-modal-title" className="text-base font-extrabold text-white leading-snug break-words">
                  {MERCHANT_COMMISSION_MODAL_TITLE}
                </h2>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق"
                  className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
                <p
                  data-testid="commission-modal-body"
                  className="text-sm font-bold text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line"
                >
                  {MERCHANT_COMMISSION_MODAL_BODY}
                </p>
              </div>

              <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md">
                <button
                  type="button"
                  data-testid="commission-modal-agree-btn"
                  onClick={() => {
                    setAgreedCommissionTerms(true);
                    requestClose();
                  }}
                  className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm cursor-pointer shadow-xs"
                >
                  فهمت، موافق
                </button>
              </div>
            </>
          )}
        </FullScreenModal>
      )}

      {/* Partner Forgot Access Code / Admin Support Modal (Courier & Merchant) */}
      {showAdminSupportModal && (
        <FullScreenModal
          onClose={() => setShowAdminSupportModal(false)}
          ariaLabelledBy="partner-forgot-code-title"
          testId="courier-forgot-code-modal"
          maxWidthClass="sm:max-w-md"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] text-white px-4 py-4 sm:px-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <HelpCircle className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h2
                    id="partner-forgot-code-title"
                    className="text-base font-extrabold text-white leading-snug break-words"
                  >
                    استعادة الرمز الخاص
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق"
                  className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {role === 'customer'
                    ? 'في حال نسيت الرمز الخاص بحسابك، تواصل مباشرة مع فريق دعم شوملي مول عبر واتساب مع ذكر رقم هاتفك المسجّل واسمك لإعادة تفعيل الدخول فوراً.'
                    : role === 'merchant'
                      ? 'في حال نسيت الرمز الخاص بحساب التاجر، تواصل مباشرة مع إدارة شوملي مول عبر واتساب مع ذكر رقم هاتفك المسجّل واسم متجرك لإعادة تفعيل الدخول فوراً.'
                      : 'في حال نسيت الرمز الخاص بحساب المندوب، تواصل مباشرة مع إدارة شوملي مول عبر واتساب مع ذكر رقم هاتفك المسجّل واسمك الكامل لإعادة تفعيل الدخول فوراً.'}
                </p>

                <div className="space-y-2.5">
                  {(() => {
                    const line = getSupportWhatsAppLineForRole(role, null, state.settings);
                    return (
                      <a
                        key={line.id}
                        href={buildWhatsAppSupportUrl(
                          line.internationalPhone,
                          role === 'customer'
                            ? CUSTOMER_FORGOT_CODE_WHATSAPP_MESSAGE
                            : role === 'merchant'
                              ? MERCHANT_FORGOT_CODE_WHATSAPP_MESSAGE
                              : COURIER_FORGOT_CODE_WHATSAPP_MESSAGE
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`courier-support-wa-${line.id}`}
                        className="w-full rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 px-4 py-3 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                            <MessageCircle className="w-5 h-5" aria-hidden="true" />
                          </div>
                          <div className="min-w-0 text-right">
                            <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                              {line.roleLabel}
                            </p>
                            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              تواصل مباشر عبر واتساب
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                          مراسلة واتساب
                        </span>
                      </a>
                    );
                  })()}
                </div>
              </div>

              <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md">
                <button
                  type="button"
                  onClick={requestClose}
                  className="w-full h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer transition-colors"
                >
                  إغلاق
                </button>
              </div>
            </>
          )}
        </FullScreenModal>
      )}
    </div>
  );
}
