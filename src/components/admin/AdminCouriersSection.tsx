import { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  IdCard,
  Search,
  Star,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { AppState, Courier, CourierStatus } from '../../types/marketplace';
import { formatIQD } from '../../utils/marketplace';
import { getCourierStatus } from '../../utils/courierAuth';
import { formatSettlementTimestampArabic } from '../../utils/settlement';
import {
  WITHDRAWAL_METHOD_LABELS,
  WITHDRAWAL_STATUS_LABELS,
} from '../../utils/courierWallet';
import { analyzeCourierDeletionImpact } from '../../utils/accountDeletion';
import { FullScreenModal } from '../FullScreenModal';
import { AccountDeleteConfirmModal } from './AccountDeleteConfirmModal';

interface AdminCouriersSectionProps {
  state: AppState;
  onUpdateCourierStatus: (
    courierId: string,
    status: CourierStatus
  ) => unknown | Promise<unknown>;
  onProcessCourierWithdrawal: (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => void;
  onDeleteCourier: (courierId: string) => void | Promise<void>;
}

type CourierFilter = 'all' | 'approved' | 'pending' | 'blocked' | 'online';

export function AdminCouriersSection({
  state,
  onUpdateCourierStatus,
  onProcessCourierWithdrawal,
  onDeleteCourier,
}: AdminCouriersSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<CourierFilter>('all');
  const [selectedCourierDocs, setSelectedCourierDocs] = useState<Courier | null>(null);
  const [deletingCourierId, setDeletingCourierId] = useState<string | null>(null);

  const deletingCourierImpact = useMemo(
    () => (deletingCourierId ? analyzeCourierDeletionImpact(state, deletingCourierId) : null),
    [state, deletingCourierId]
  );

  const filteredCouriers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.couriers.filter((c) => {
      const st = getCourierStatus(c);
      if (filter === 'approved' && st !== 'approved') return false;
      if (filter === 'pending' && st !== 'pending') return false;
      if (filter === 'blocked' && st !== 'blocked') return false;
      if (filter === 'online' && !(st === 'approved' && c.isAvailable !== false)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.residenceAddress ?? '').toLowerCase().includes(q) ||
        (c.vehicleInfo ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.couriers, searchQuery, filter]);

  const withdrawalRequests = state.courierWithdrawalRequests ?? [];

  return (
    <section
      aria-labelledby="admin-couriers-heading"
      data-testid="admin-section-couriers"
      className="space-y-5"
    >
      {/* Header & Filter Bar */}
      <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 id="admin-couriers-heading" className="text-base font-extrabold text-white">
              إدارة المناديب والتوصيل ({filteredCouriers.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              مراجعة وتوثيق المستمسكات (قبول / رفض)، متابعة حالة التواجد والأرصدة المستحقة على كل مندوب.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <label htmlFor="admin-couriers-search" className="sr-only">
              ابحث عن مندوب بالاسم أو الهاتف
            </label>
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="admin-couriers-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم المندوب أو رقم الهاتف..."
              className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        <div
          role="group"
          aria-label="تصفية المناديب"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          {[
            { id: 'all' as const, label: 'الكل' },
            { id: 'online' as const, label: 'متاح الآن' },
            { id: 'approved' as const, label: 'معتمد' },
            { id: 'pending' as const, label: 'بانتظار التوثيق' },
            { id: 'blocked' as const, label: 'مرفوض / محظور' },
          ].map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.id)}
                className={`h-9 px-3.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#D4A243] text-black'
                    : 'bg-[#0B0E14] text-slate-300 border border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Couriers List (Table on Desktop, Cards on Mobile) */}
      {filteredCouriers.length === 0 ? (
        <div className="rounded-2xl bg-[#121722] border border-slate-800 p-10 text-center text-xs text-slate-400">
          لا يوجد مناديب مطابقون للبحث أو الفلتر المختار.
        </div>
      ) : (
        <>
          <div className="hidden lg:block rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0F141F] text-slate-400">
                    <th className="py-3.5 px-4 font-bold">المندوب والمركبة</th>
                    <th className="py-3.5 px-3 font-bold">الهاتف والتقييم</th>
                    <th className="py-3.5 px-3 font-bold">حالة التواجد</th>
                    <th className="py-3.5 px-3 font-bold">التوصيلات</th>
                    <th className="py-3.5 px-3 font-bold">أرباح المندوب</th>
                    <th className="py-3.5 px-3 font-bold">المستحق للإدارة</th>
                    <th className="py-3.5 px-3 font-bold">حالة الحساب</th>
                    <th className="py-3.5 px-4 font-bold">المستمسكات والإجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredCouriers.map((c) => {
                    const status = getCourierStatus(c);
                    const isOnline = status === 'approved' && c.isAvailable !== false;
                    const collected = Math.max(0, Math.round(c.collectedCashTotal ?? 0));
                    const wages = Math.max(0, Math.round(c.deliveryWagesTaken ?? c.walletBalance));
                    const cashDue = Math.max(
                      0,
                      Math.round(c.cashDueToAdmin ?? Math.max(0, collected - wages))
                    );

                    return (
                      <tr
                        key={c.id}
                        data-testid={`admin-courier-row-${c.id}`}
                        className="hover:bg-slate-800/35 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-extrabold text-white">{c.name}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {[c.vehicleInfo, c.plateNumber, c.residenceAddress]
                              .filter(Boolean)
                              .join(' · ') || 'مندوب توصيل داخل الشوملي'}
                          </div>
                        </td>

                        <td className="py-3.5 px-3">
                          <div className="font-mono-num text-slate-200">{c.phone}</div>
                          <div className="inline-flex items-center gap-1 text-[11px] text-[#F5D076] font-mono-num mt-0.5">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                            <span>{c.rating.toFixed(1)}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span
                            data-testid={`admin-courier-presence-${c.id}`}
                            className={`font-extrabold ${
                              isOnline ? 'text-emerald-400' : 'text-slate-400'
                            }`}
                          >
                            {isOnline ? 'متاح للتوصيل' : 'غير متاح'}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 font-mono-num font-bold text-slate-200 whitespace-nowrap">
                          {c.deliveriesCount}
                        </td>

                        <td className="py-3.5 px-3 font-mono-num font-bold text-[#F5D076] whitespace-nowrap">
                          {formatIQD(c.walletBalance)}
                        </td>

                        <td
                          data-testid={`admin-courier-due-${c.id}`}
                          className="py-3.5 px-3 font-mono-num font-extrabold text-emerald-400 whitespace-nowrap"
                        >
                          {formatIQD(cashDue)}
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span
                            data-testid={`admin-courier-status-${c.id}`}
                            className={`font-extrabold ${
                              status === 'approved'
                                ? 'text-emerald-400'
                                : status === 'pending'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                            }`}
                          >
                            {status === 'approved'
                              ? 'معتمد'
                              : status === 'pending'
                                ? 'بانتظار التوثيق'
                                : status === 'rejected'
                                  ? 'مرفوض'
                                  : 'محظور'}
                          </span>
                          {status === 'rejected' && c.rejectionReason && (
                            <div
                              className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[140px]"
                              title={c.rejectionReason}
                            >
                              {c.rejectionReason}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`admin-courier-docs-btn-${c.id}`}
                              onClick={() => setSelectedCourierDocs(c)}
                              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <IdCard className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                              <span>المستمسكات</span>
                            </button>

                            {status !== 'approved' ? (
                              <button
                                type="button"
                                onClick={() => onUpdateCourierStatus(c.id, 'approved')}
                                className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>قبول</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onUpdateCourierStatus(c.id, 'blocked')}
                                className="h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>إيقاف</span>
                              </button>
                            )}

                            <button
                              type="button"
                              data-testid={`admin-delete-courier-${c.id}`}
                              aria-label={`حذف الحساب ${c.name}`}
                              onClick={() => setDeletingCourierId(c.id)}
                              className="h-8 px-2.5 rounded-lg bg-red-600/15 hover:bg-red-600/30 border border-red-500/40 text-red-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>حذف الحساب</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Courier Cards */}
          <div className="lg:hidden space-y-3">
            {filteredCouriers.map((c) => {
              const status = getCourierStatus(c);
              const isOnline = status === 'approved' && c.isAvailable !== false;
              const collected = Math.max(0, Math.round(c.collectedCashTotal ?? 0));
              const wages = Math.max(0, Math.round(c.deliveryWagesTaken ?? c.walletBalance));
              const cashDue = Math.max(
                0,
                Math.round(c.cashDueToAdmin ?? Math.max(0, collected - wages))
              );

              return (
                <article
                  key={c.id}
                  className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-white">{c.name}</h3>
                      <p className="text-xs text-slate-400 font-mono-num mt-0.5">
                        {c.phone} · ★ {c.rating.toFixed(1)} · {c.deliveriesCount} توصيلة
                      </p>
                    </div>
                    <span
                      className={`text-xs font-extrabold whitespace-nowrap ${
                        isOnline ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {isOnline ? 'متاح الآن' : 'غير متاح'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80 text-xs">
                    <div>
                      <span className="text-slate-400 block">أجور التوصيل</span>
                      <span className="font-mono-num font-extrabold text-[#F5D076]">
                        {formatIQD(c.walletBalance)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">المستحق للإدارة</span>
                      <span className="font-mono-num font-extrabold text-emerald-400">
                        {formatIQD(cashDue)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedCourierDocs(c)}
                      className="h-9 rounded-xl bg-slate-800 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <IdCard className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                      <span>مراجعة المستمسكات</span>
                    </button>

                    {status !== 'approved' ? (
                      <button
                        type="button"
                        onClick={() => onUpdateCourierStatus(c.id, 'approved')}
                        className="h-9 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>قبول وتفعيل</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onUpdateCourierStatus(c.id, 'blocked')}
                        className="h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>رفض / إيقاف</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`admin-delete-courier-mobile-${c.id}`}
                      aria-label={`حذف الحساب ${c.name}`}
                      onClick={() => setDeletingCourierId(c.id)}
                      className="col-span-2 h-9 rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/40 text-red-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>حذف الحساب</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Courier Withdrawal Requests Queue */}
      <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#F5D076]" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-white">
              طلبات سحب أرباح المناديب ({withdrawalRequests.length})
            </h3>
          </div>
        </div>

        {withdrawalRequests.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4">
            لا توجد طلبات سحب أرباح معلّقة حالياً.
          </p>
        ) : (
          <div className="divide-y divide-slate-800">
            {withdrawalRequests.map((req) => (
              <div
                key={req.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5 text-xs">
                  <div className="font-bold text-white">
                    {req.courierName}{' '}
                    <span className="font-mono-num text-slate-400">({req.courierPhone})</span>
                  </div>
                  <div className="text-slate-400 flex flex-wrap items-center gap-2">
                    <span className="font-mono-num font-extrabold text-[#F5D076]">
                      {formatIQD(req.amount)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{WITHDRAWAL_METHOD_LABELS[req.method]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {formatSettlementTimestampArabic(req.requestedAt)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {req.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onProcessCourierWithdrawal(req.id, 'approved')}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer"
                      >
                        موافقة وصرف
                      </button>
                      <button
                        type="button"
                        onClick={() => onProcessCourierWithdrawal(req.id, 'rejected')}
                        className="h-8 px-3 rounded-lg bg-red-500/15 border border-red-500/35 text-red-300 text-xs font-extrabold cursor-pointer"
                      >
                        رفض
                      </button>
                    </>
                  ) : (
                    <span
                      className={`text-xs font-extrabold ${
                        req.status === 'approved' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {WITHDRAWAL_STATUS_LABELS[req.status]}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Courier KYC & Documents Review Modal */}
      {selectedCourierDocs && (
        <FullScreenModal
          onClose={() => setSelectedCourierDocs(null)}
          ariaLabelledBy="courier-docs-title"
          testId="admin-courier-docs-modal"
          maxWidthClass="sm:max-w-2xl"
          surface="dark"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 px-5 py-4 border-b border-slate-800 bg-[#121722] flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <IdCard className="w-5 h-5 text-[#F5D076] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3 id="courier-docs-title" className="text-base font-extrabold text-white">
                      توثيق مستمسكات المندوب: {selectedCourierDocs.name}
                    </h3>
                    <p className="text-xs text-slate-400 font-mono-num mt-0.5">
                      {selectedCourierDocs.phone}
                      {selectedCourierDocs.vehicleInfo ? ` · ${selectedCourierDocs.vehicleInfo}` : ''}
                      {selectedCourierDocs.plateNumber ? ` (${selectedCourierDocs.plateNumber})` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق نافذة المستمسكات"
                  className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                {selectedCourierDocs.residenceAddress && (
                  <div className="rounded-xl bg-[#0B0E14] border border-slate-800 px-3.5 py-2.5 text-xs">
                    <span className="text-slate-400 font-bold">عنوان السكن: </span>
                    <span className="text-white font-bold">{selectedCourierDocs.residenceAddress}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { label: 'وجه الهوية الوطنية', src: selectedCourierDocs.nationalIdFrontImage },
                    { label: 'ظهر الهوية الوطنية', src: selectedCourierDocs.nationalIdBackImage },
                    { label: 'وجه بطاقة السكن', src: selectedCourierDocs.residenceCardImage },
                    { label: 'ظهر بطاقة السكن', src: selectedCourierDocs.residenceCardBackImage },
                  ].map((doc) => (
                    <div
                      key={doc.label}
                      className="rounded-xl border border-slate-800 bg-[#0B0E14] p-3 space-y-2"
                    >
                      <p className="text-xs font-bold text-[#F5D076]">{doc.label}</p>
                      {doc.src ? (
                        <img
                          src={doc.src}
                          alt={doc.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-36 object-cover rounded-lg border border-slate-700"
                        />
                      ) : (
                        <div className="h-36 rounded-lg border border-dashed border-slate-700 flex items-center justify-center text-xs text-slate-500">
                          لم تُرفع صورة بعد
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="sticky bottom-0 z-20 shrink-0 px-5 py-4 border-t border-slate-800 bg-[#121722] flex flex-wrap items-center justify-end gap-2.5">
                {getCourierStatus(selectedCourierDocs) !== 'approved' && (
                  <button
                    type="button"
                    data-testid="admin-modal-approve-courier"
                    onClick={() => {
                      onUpdateCourierStatus(selectedCourierDocs.id, 'approved');
                      setSelectedCourierDocs(null);
                    }}
                    className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>قبول وتوثيق المندوب</span>
                  </button>
                )}
                {getCourierStatus(selectedCourierDocs) !== 'blocked' && (
                  <button
                    type="button"
                    data-testid="admin-modal-reject-courier"
                    onClick={() => {
                      onUpdateCourierStatus(selectedCourierDocs.id, 'blocked');
                      setSelectedCourierDocs(null);
                    }}
                    className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-4 h-4" aria-hidden="true" />
                    <span>رفض / إيقاف الحساب</span>
                  </button>
                )}
              </div>
            </>
          )}
        </FullScreenModal>
      )}
      {/* Delete Courier Safety Confirmation Modal */}
      {deletingCourierImpact && (
        <AccountDeleteConfirmModal
          target={{ type: 'courier', impact: deletingCourierImpact }}
          onCancel={() => setDeletingCourierId(null)}
          onConfirm={() => {
            const targetId = deletingCourierImpact.courier.id;
            setDeletingCourierId(null);
            if (selectedCourierDocs?.id === targetId) {
              setSelectedCourierDocs(null);
            }
            onDeleteCourier(targetId);
          }}
        />
      )}
    </section>
  );
}
