import { useState } from 'react';
import {
  Briefcase,
  Check,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  MapPin,
  Plus,
  Save,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { CustomerSavedAddress } from '../types/marketplace';
import {
  CUSTOMER_BIO_MAX_LENGTH,
  formatCleanCustomerAddress,
  sanitizeCustomerBio,
  validateCustomerProfileEdit,
} from '../utils/customerAccount';
import { FullScreenModal } from './FullScreenModal';

interface CustomerProfileEditModalProps {
  initialName: string;
  initialPhone: string;
  initialBackupPhone?: string;
  initialBio?: string;
  accessCode: string;
  initialAddress: string;
  initialSavedAddresses: CustomerSavedAddress[];
  initialActiveAddressId?: string;
  onSave: (payload: {
    name: string;
    phone: string;
    backupPhone?: string;
    bio?: string;
    address: string;
    savedAddresses: CustomerSavedAddress[];
    activeAddressId?: string;
  }) => void;
  onClose: () => void;
}

const ADDRESS_LABEL_PRESETS = ['المنزل', 'العمل', 'منزل العائلة'] as const;

export function CustomerProfileEditModal({
  initialName,
  initialPhone,
  initialBackupPhone = '',
  initialBio = '',
  accessCode,
  initialAddress,
  initialSavedAddresses,
  initialActiveAddressId,
  onSave,
  onClose,
}: CustomerProfileEditModalProps) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [backupPhone, setBackupPhone] = useState(initialBackupPhone);
  const [bio, setBio] = useState(initialBio);
  const [showAccessCode, setShowAccessCode] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState<CustomerSavedAddress[]>(() =>
    initialSavedAddresses.map((addr) => ({
      ...addr,
      address: formatCleanCustomerAddress(addr.address),
    }))
  );
  const [activeAddressId, setActiveAddressId] = useState<string>(
    initialActiveAddressId || initialSavedAddresses[0]?.id || ''
  );
  const [address, setAddress] = useState(() => formatCleanCustomerAddress(initialAddress));
  const [newAddrLabel, setNewAddrLabel] = useState<string>('العمل');
  const [newAddrNeighborhood, setNewAddrNeighborhood] = useState<string>('');
  const [newAddrDetails, setNewAddrDetails] = useState('');
  const [showAddAddressForm, setShowAddAddressForm] = useState(false);
  const [error, setError] = useState('');

  const handleSelectSavedAddress = (item: CustomerSavedAddress) => {
    setActiveAddressId(item.id);
    setAddress(formatCleanCustomerAddress(item.address));
    setError('');
  };

  const handleAddSavedAddress = () => {
    const cleanArea = newAddrNeighborhood.trim();
    if (!cleanArea) {
      setError('يرجى كتابة اسم المنطقة أو الحي أولاً.');
      return;
    }
    const label = newAddrLabel.trim() || 'عنوان آخر';
    const combined = newAddrDetails.trim()
      ? `${cleanArea} - ${newAddrDetails.trim()}`
      : cleanArea;
    const cleanAddr = formatCleanCustomerAddress(combined);
    const created: CustomerSavedAddress = {
      id: `addr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      label,
      address: cleanAddr,
    };
    setSavedAddresses((prev) => [...prev, created]);
    setActiveAddressId(created.id);
    setAddress(cleanAddr);
    setNewAddrNeighborhood('');
    setNewAddrDetails('');
    setShowAddAddressForm(false);
    setError('');
  };

  const handleDeleteSavedAddress = (id: string) => {
    setSavedAddresses((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((a) => a.id !== id);
      if (activeAddressId === id && next[0]) {
        setActiveAddressId(next[0].id);
        setAddress(next[0].address);
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const validation = validateCustomerProfileEdit({
      name,
      phone,
      backupPhone,
      address,
    });
    if (!validation.ok || !validation.normalizedPhone || !validation.cleanAddress) {
      setError(validation.error ?? 'يرجى التحقق من البيانات المدخلة.');
      return;
    }

    const updatedSaved = savedAddresses.map((item) =>
      item.id === activeAddressId
        ? { ...item, address: validation.cleanAddress! }
        : item
    );

    const hasMatch = updatedSaved.some((item) => item.address === validation.cleanAddress);
    const finalSaved = hasMatch
      ? updatedSaved
      : [
          ...updatedSaved,
          {
            id: `addr-${Date.now()}`,
            label: 'العنوان الرئيسي',
            address: validation.cleanAddress,
          },
        ];

    onSave({
      name: name.trim(),
      phone: validation.normalizedPhone,
      backupPhone: backupPhone.trim() || undefined,
      bio: sanitizeCustomerBio(bio),
      address: validation.cleanAddress,
      savedAddresses: finalSaved,
      activeAddressId: activeAddressId || finalSaved[0]?.id,
    });
  };

  return (
    <FullScreenModal
      onClose={onClose}
      ariaLabel="تعديل بيانات الحساب والعناوين"
      maxWidthClass="sm:max-w-lg"
      testId="customer-profile-edit-modal"
    >
      {({ requestClose }) => (
        <>
          {/* Sticky Header */}
          <div className="sticky top-0 z-10 px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <User className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  تعديل البيانات والعناوين
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  حدّث اسمك، رقم هاتفك، وعناوين التوصيل المحفوظة
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label="إغلاق نافذة تعديل البيانات"
              className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

      {/* Scrollable Body */}
      <form
        id="customer-profile-edit-form"
        onSubmit={handleSubmit}
        className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5"
      >
        {/* Basic Info */}
        <div className="space-y-3">
          <div>
            <label
              htmlFor="edit-customer-name"
              className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1"
            >
              الاسم الكامل
            </label>
            <input
              id="edit-customer-name"
              data-testid="edit-profile-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: علي حسين الشوملي"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-semibold focus:border-[#1D63D8] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-customer-phone"
                className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1"
              >
                رقم الهاتف
              </label>
              <input
                id="edit-customer-phone"
                data-testid="edit-profile-phone-input"
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="07801234567"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono-num text-right focus:border-[#1D63D8] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="edit-customer-backup-phone"
                className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1"
              >
                رقم احتياطي (اختياري)
              </label>
              <input
                id="edit-customer-backup-phone"
                type="tel"
                dir="ltr"
                value={backupPhone}
                onChange={(e) => setBackupPhone(e.target.value)}
                placeholder="0770xxxxxxx"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono-num text-right focus:border-[#1D63D8] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="edit-customer-bio"
                className="block text-xs font-extrabold text-slate-700 dark:text-slate-300"
              >
                النبذة التعريفية (اختياري)
              </label>
              <span
                data-testid="edit-profile-bio-counter"
                dir="ltr"
                className="text-[11px] font-mono-num font-bold text-slate-400 dark:text-slate-500"
              >
                {bio.length} / {CUSTOMER_BIO_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="edit-customer-bio"
              data-testid="edit-profile-bio-input"
              rows={2}
              maxLength={CUSTOMER_BIO_MAX_LENGTH}
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, CUSTOMER_BIO_MAX_LENGTH))}
              placeholder="اكتب نبذة قصيرة عنك (تظهر في صفحتك الشخصية)..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-medium leading-relaxed resize-none focus:border-[#1D63D8] focus:outline-none"
            />
          </div>

          {/* Read-only Account Access Code Box (masked by default with Eye / EyeOff toggle) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                الرمز الخاص بالحساب
              </span>
              <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                للعرض فقط
              </span>
            </div>
            <div
              data-testid="modal-customer-access-code-box"
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-[#C99535]/60 text-xs sm:text-sm font-extrabold text-[#8A5E10] dark:text-[#F5D076]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">الرمز الخاص بالحساب:</span>
                <span
                  data-testid="customer-access-code-badge"
                  className="font-mono-num tracking-wider select-all"
                  dir="ltr"
                >
                  {showAccessCode ? accessCode : '••••••'}
                </span>
              </div>
              <button
                type="button"
                data-testid="toggle-customer-access-code-btn"
                aria-label={
                  showAccessCode
                    ? 'إخفاء الرمز الخاص بالحساب'
                    : 'إظهار الرمز الخاص بالحساب'
                }
                aria-pressed={showAccessCode}
                onClick={() => setShowAccessCode((prev) => !prev)}
                className="p-1 rounded-lg text-[#8A5E10] dark:text-[#F5D076] hover:bg-amber-200/60 dark:hover:bg-amber-900/60 transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center"
              >
                {showAccessCode ? (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-customer-address"
              className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1"
            >
              المنطقة / الحي (عنوان التوصيل النشط)
            </label>
            <input
              id="edit-customer-address"
              data-testid="edit-profile-address-input"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-semibold focus:border-[#1D63D8] focus:outline-none"
            />
          </div>
        </div>

        {/* Saved Addresses Section */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>العناوين المحفوظة ({savedAddresses.length})</span>
            </h3>
            <button
              type="button"
              data-testid="toggle-add-saved-address-btn"
              onClick={() => setShowAddAddressForm((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-950 text-[#1D63D8] dark:text-[#60A5FA] text-xs font-extrabold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showAddAddressForm ? 'إلغاء' : 'إضافة عنوان'}</span>
            </button>
          </div>

          <div className="space-y-2">
            {savedAddresses.map((item) => {
              const isSelected = item.id === activeAddressId;
              const LabelIcon = item.label === 'العمل' ? Briefcase : Home;
              return (
                <div
                  key={item.id}
                  data-testid={`saved-address-item-${item.id}`}
                  className={`rounded-2xl border p-3 flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'border-[#1D63D8] bg-blue-50/70 dark:bg-blue-950/40 dark:border-[#60A5FA]'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSavedAddress(item)}
                    className="flex items-center gap-2.5 text-right flex-1 min-w-0 cursor-pointer"
                  >
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#1D63D8] text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {isSelected ? (
                        <Check className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <LabelIcon className="w-4 h-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="block text-xs font-extrabold text-slate-900 dark:text-white">
                        {item.label}
                      </span>
                      <span className="block text-xs text-slate-600 dark:text-slate-300 truncate">
                        {item.address}
                      </span>
                    </div>
                  </button>

                  {savedAddresses.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedAddress(item.id)}
                      aria-label={`حذف عنوان ${item.label}`}
                      className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {showAddAddressForm && (
            <div
              data-testid="add-saved-address-form"
              className="rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/25 p-3.5 space-y-3"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {ADDRESS_LABEL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setNewAddrLabel(preset)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      newAddrLabel === preset
                        ? 'bg-[#1D63D8] text-white'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="new-addr-label"
                    className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    تسمية العنوان
                  </label>
                  <input
                    id="new-addr-label"
                    data-testid="new-address-label-input"
                    type="text"
                    value={newAddrLabel}
                    onChange={(e) => setNewAddrLabel(e.target.value)}
                    placeholder="المنزل / العمل..."
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-addr-area"
                    className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    المنطقة / الحي
                  </label>
                  <input
                    id="new-addr-area"
                    data-testid="new-address-area-input"
                    type="text"
                    value={newAddrNeighborhood}
                    onChange={(e) => {
                      setNewAddrNeighborhood(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#1D63D8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="new-addr-details"
                  className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                >
                  أقرب نقطة دالة (اختياري)
                </label>
                <input
                  id="new-addr-details"
                  data-testid="new-address-details-input"
                  type="text"
                  value={newAddrDetails}
                  onChange={(e) => setNewAddrDetails(e.target.value)}
                  placeholder="مثال: قرب دائرة البلدية أو السوق الكبير"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="button"
                data-testid="confirm-add-saved-address-btn"
                onClick={handleAddSavedAddress}
                className="w-full h-10 rounded-xl bg-[#1D63D8] hover:bg-[#083B9C] text-white font-extrabold text-xs cursor-pointer"
              >
                حفظ هذا العنوان وتحديده
              </button>
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-xs font-bold text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        )}
      </form>

      {/* Sticky Footer */}
      <div className="sticky bottom-0 z-10 px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center gap-2.5 shrink-0">
        <button
          type="submit"
          form="customer-profile-edit-form"
          data-testid="save-profile-edit-btn"
          className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" aria-hidden="true" />
          <span>حفظ التعديلات</span>
        </button>
        <button
          type="button"
          onClick={requestClose}
          className="h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
        >
          إلغاء
        </button>
      </div>
        </>
      )}
    </FullScreenModal>
  );
}
