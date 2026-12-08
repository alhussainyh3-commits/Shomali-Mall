import { useMemo, useState } from 'react';
import { Check, Package, Search, Store, X } from 'lucide-react';
import type { Product } from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';

interface ReelProductPickerSheetProps {
  products: Product[];
  selectedProductId: string;
  onSelect: (productId: string) => void;
  onClose: () => void;
}

export function ReelProductPickerSheet({
  products,
  selectedProductId,
  onSelect,
  onClose,
}: ReelProductPickerSheetProps) {
  const [query, setQuery] = useState('');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const filteredProducts = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return products;
    return products.filter((p) => p.name.toLowerCase().includes(trimmed));
  }, [products, query]);

  const handlePick = (productId: string) => {
    onSelect(productId);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reel-product-picker-title"
      data-testid="reel-product-picker-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[80dvh] bg-white dark:bg-[#11192C] rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Grab Handle (Mobile) */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden" aria-hidden="true">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Sheet Header */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <h3
            id="reel-product-picker-title"
            className="text-base font-extrabold text-slate-900 dark:text-white"
          >
            ربط بمنتج
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق قائمة المنتجات"
            className="min-w-[40px] min-h-[40px] w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Optional Quick Search when store has > 5 products */}
        {products.length > 5 && (
          <div className="px-4 pt-3 pb-1">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث عن منتج..."
                aria-label="ابحث عن منتج"
                className="w-full h-10 pr-10 pl-3 rounded-xl bg-slate-100 dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 border border-transparent focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Scrollable Options */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] space-y-1.5">
          {/* General Store Reel Option */}
          <button
            type="button"
            data-testid="reel-product-option-general"
            onClick={() => handlePick('')}
            className={`w-full min-h-[60px] p-2.5 rounded-2xl flex items-center gap-3 text-right transition-colors cursor-pointer ${
              selectedProductId === ''
                ? 'bg-blue-50/90 dark:bg-blue-950/40 ring-1 ring-[#1D63D8]/40 dark:ring-[#60A5FA]/40'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#2B7AE4]/15 to-[#083B9C]/15 dark:from-[#2B7AE4]/25 dark:to-[#083B9C]/30 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                ريلز عام للمتجر
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                بدون ربط بمنتج محدد
              </p>
            </div>
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                selectedProductId === ''
                  ? 'bg-[#1D63D8] text-white'
                  : 'border border-slate-300 dark:border-slate-700'
              }`}
              aria-hidden="true"
            >
              {selectedProductId === '' && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
            </div>
          </button>

          {filteredProducts.length > 0 && (
            <div className="pt-1 pb-0.5 px-2">
              <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                منتجات المتجر ({filteredProducts.length})
              </p>
            </div>
          )}

          {filteredProducts.map((product) => {
            const isSelected = selectedProductId === product.id;
            const hasValidImage = Boolean(product.image?.trim()) && !failedImages[product.id];

            return (
              <button
                key={product.id}
                type="button"
                data-testid={`reel-product-option-${product.id}`}
                onClick={() => handlePick(product.id)}
                className={`w-full min-h-[64px] p-2.5 rounded-2xl flex items-center gap-3 text-right transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-blue-50/90 dark:bg-blue-950/40 ring-1 ring-[#1D63D8]/40 dark:ring-[#60A5FA]/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                {hasValidImage ? (
                  <img
                    src={product.image}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                    }
                    className="w-12 h-12 rounded-xl object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center shrink-0">
                    <Package className="w-5 h-5" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {product.name}
                  </p>
                  <p className="text-xs font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num mt-0.5">
                    {formatIQD(product.price)}
                  </p>
                </div>

                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    isSelected
                      ? 'bg-[#1D63D8] text-white'
                      : 'border border-slate-300 dark:border-slate-700'
                  }`}
                  aria-hidden="true"
                >
                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                </div>
              </button>
            );
          })}

          {products.length > 0 && filteredProducts.length === 0 && (
            <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
              لا توجد منتجات مطابقة للبحث
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
