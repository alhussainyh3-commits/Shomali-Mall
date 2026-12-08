import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useModalTransition } from '../hooks/useModalTransition';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  const { requestClose, backdropClass, sheetClass } = useModalTransition({
    isOpen: showGuideModal,
    onClose: () => setShowGuideModal(false),
  });

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="h-9 sm:h-10 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1D63D8] border border-blue-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-[#60A5FA] dark:border-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="sm:hidden">تثبيت التطبيق</span>
        <span className="hidden sm:inline">تثبيت على سطح المكتب</span>
      </button>

      {showGuideModal && (
        <div
          className={`fixed inset-0 z-[70] w-full h-[100dvh] bg-white dark:bg-[#11192C] sm:bg-black/60 sm:backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4 ${backdropClass}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) requestClose();
          }}
        >
          <div
            className={`bg-white dark:bg-[#11192C] rounded-none sm:rounded-3xl sm:max-w-md w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] shadow-none sm:shadow-2xl border-0 sm:border sm:border-slate-200 sm:dark:border-slate-800 flex flex-col overflow-hidden ${sheetClass}`}
          >
            <div className="sticky top-0 z-20 shrink-0 px-4 py-4 sm:px-6 sm:py-5 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="أيقونة شوملي مول الرسمية"
                  className="w-11 h-11 rounded-xl object-contain shrink-0"
                />
                <div className="min-w-0">
                  <h2 id="pwa-install-guide-title" className="text-base font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                    إضافة شوملي مول إلى سطح المكتب
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">تثبيت التطبيق بالأيقونة الرسمية</p>
                </div>
              </div>
              <button
                type="button"
                onClick={requestClose}
                aria-label="إغلاق"
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {isIOS ? (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-700 dark:text-slate-300 space-y-2 leading-relaxed">
                  <p className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                    خطوات التثبيت على الآيفون والآيباد:
                  </p>
                  <p>1. اضغط على زر المشاركة (Share) في أسفل متصفح Safari.</p>
                  <p>2. اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen) لتظهر الأيقونة الرسمية.</p>
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-700 dark:text-slate-300 space-y-2 leading-relaxed">
                  <p className="font-bold text-slate-900 dark:text-white">خطوات التثبيت على الكمبيوتر والأندرويد:</p>
                  <p>1. افتح قائمة المتصفح (أو أيقونة التثبيت في شريط العنوان أعلى المتصفح).</p>
                  <p>2. اختر «تثبيت شوملي مول» أو «إضافة إلى الشاشة الرئيسية» وسيظهر بالأيقونة الرسمية على سطح المكتب.</p>
                </div>
              )}
            </div>

            <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md">
              <button
                type="button"
                onClick={requestClose}
                className="w-full h-12 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
