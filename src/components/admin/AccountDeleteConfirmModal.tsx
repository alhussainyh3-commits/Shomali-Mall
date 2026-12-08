import { AlertTriangle, Trash2, X } from 'lucide-react';
import type {
  CourierDeletionImpact,
  MerchantDeletionImpact,
} from '../../utils/accountDeletion';
import { formatIQD } from '../../utils/marketplace';
import { FullScreenModal } from '../FullScreenModal';

type AccountDeleteTarget =
  | { type: 'merchant'; impact: MerchantDeletionImpact }
  | { type: 'courier'; impact: CourierDeletionImpact };

interface AccountDeleteConfirmModalProps {
  target: AccountDeleteTarget;
  onCancel: () => void;
  onConfirm: () => void;
}

export function AccountDeleteConfirmModal({
  target,
  onCancel,
  onConfirm,
}: AccountDeleteConfirmModalProps) {
  const isMerchant = target.type === 'merchant';
  const accountTitle = isMerchant
    ? target.impact.merchant.storeName
    : target.impact.courier.name;
  const accountSubtitle = isMerchant
    ? `${target.impact.merchant.ownerName} · ${target.impact.merchant.phone}`
    : target.impact.courier.phone;

  const hasRiskWarning = target.impact.hasRiskWarning;

  return (
    <FullScreenModal
      onClose={onCancel}
      ariaLabelledBy="delete-account-modal-title"
      testId="admin-delete-account-modal"
      maxWidthClass="sm:max-w-md"
      surface="dark"
    >
      {({ requestClose }) => (
        <>
          <div className="sticky top-0 z-20 shrink-0 px-5 py-4 border-b border-slate-800 bg-[#121722] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3
                  id="delete-account-modal-title"
                  className="text-base font-extrabold text-white"
                >
                  {isMerchant ? 'تأكيد حذف المتجر وحساب التاجر' : 'تأكيد حذف حساب المندوب'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  إجراء نهائي لا يمكن التراجع عنه
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label="إغلاق نافذة تأكيد الحذف"
              className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-right bg-[#121722]">
            {/* Target Account Identity Summary */}
            <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-1">
              <p className="text-xs font-semibold text-slate-400">
                {isMerchant ? 'المتجر المستهدف بالحذف' : 'المندوب المستهدف بالحذف'}
              </p>
              <p
                data-testid="delete-account-target-name"
                className="text-base font-extrabold text-white"
              >
                {accountTitle}
              </p>
              <p className="text-xs text-slate-400 font-mono-num">{accountSubtitle}</p>
            </div>

            {/* Active Orders / Unsettled Balances Safety Warning */}
            {hasRiskWarning && (
              <div
                role="alert"
                data-testid="delete-account-risk-warning"
                className="rounded-xl bg-[#241A0E] border border-amber-500/50 p-4 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-amber-300 font-extrabold text-xs sm:text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>تنبيه هام قبل المتابعة</span>
                </div>

                <ul className="space-y-1.5 text-xs text-amber-100/90 leading-relaxed">
                  {target.impact.activeOrdersCount > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span>طلبات نشطة جارية حالياً</span>
                      <strong className="font-mono-num text-amber-300">
                        {target.impact.activeOrdersCount} طلب
                      </strong>
                    </li>
                  )}

                  {isMerchant && target.impact.unsettledBalance > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span>مبالغ غير مصفّاة في محفظة المتجر</span>
                      <strong className="font-mono-num text-amber-300">
                        {formatIQD(target.impact.unsettledBalance)}
                      </strong>
                    </li>
                  )}

                  {!isMerchant && target.impact.unsettledDueToAdmin > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span>مبالغ مستحقة للإدارة لم تُصفّى بعد</span>
                      <strong className="font-mono-num text-amber-300">
                        {formatIQD(target.impact.unsettledDueToAdmin)}
                      </strong>
                    </li>
                  )}

                  {!isMerchant && target.impact.unsettledWalletBalance > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span>أرباح توصيل غير مصفّاة للمندوب</span>
                      <strong className="font-mono-num text-amber-300">
                        {formatIQD(target.impact.unsettledWalletBalance)}
                      </strong>
                    </li>
                  )}

                  {!isMerchant && target.impact.pendingWithdrawalsCount > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span>طلبات سحب أرباح معلّقة</span>
                      <strong className="font-mono-num text-amber-300">
                        {target.impact.pendingWithdrawalsCount} ({formatIQD(target.impact.pendingWithdrawalsTotal)})
                      </strong>
                    </li>
                  )}
                </ul>

                <p className="text-[11px] text-amber-200/80 pt-1 border-t border-amber-700/40">
                  يُفضّل تصفية المستحقات المالية أو إنهاء الطلبات الجارية قبل الحذف النهائي.
                </p>
              </div>
            )}

            {/* What Gets Removed vs Preserved */}
            <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
              {isMerchant ? (
                <>
                  <p>
                    سيتم حذف حساب التاجر وملف المتجر وجميع منتجاته (
                    <span className="font-mono-num font-bold text-white">
                      {target.impact.productsCount}
                    </span>
                    ) وفيديوهات الريلز الخاصة به (
                    <span className="font-mono-num font-bold text-white">
                      {target.impact.reelsCount}
                    </span>
                    ) نهائياً، مع تسجيل خروجه تلقائياً إذا كان متصلاً.
                  </p>
                  <p className="text-slate-400">
                    ستبقى سجلات الطلبات التاريخية المكتملة (
                    <span className="font-mono-num font-semibold text-slate-200">
                      {target.impact.historicalOrdersCount}
                    </span>
                    ) وفواتير الزبائن وتقارير المحاسبة محفوظة بالكامل باسم المتجر دون أي تأثير.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    سيتم حذف حساب المندوب وملفه الشخصي ومستمسكاته نهائياً، مع تسجيل خروجه تلقائياً إذا كان متصلاً وإعادة أي طلب نشط لقائمة التوزيع.
                  </p>
                  <p className="text-slate-400">
                    سيبقى سجل توصيلاته السابقة (
                    <span className="font-mono-num font-semibold text-slate-200">
                      {target.impact.completedDeliveriesCount}
                    </span>
                    ) وسجلات المحاسبة والتصفيات محفوظة بالكامل دون أي أخطاء.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="sticky bottom-0 z-20 shrink-0 px-5 py-4 border-t border-slate-800 bg-[#121722] flex items-center justify-end gap-2.5">
            <button
              type="button"
              data-testid="admin-cancel-delete-account-btn"
              onClick={requestClose}
              className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              إلغاء
            </button>
            <button
              type="button"
              data-testid="admin-confirm-delete-account-btn"
              onClick={onConfirm}
              className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تأكيد الحذف النهائي</span>
            </button>
          </div>
        </>
      )}
    </FullScreenModal>
  );
}
