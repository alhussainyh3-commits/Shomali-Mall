import { useState } from 'react';
import {
  ArrowRight,
  Clapperboard,
  Heart,
  ShoppingBag,
  Store,
} from 'lucide-react';
import type { Merchant, Product, ProductReel } from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import { ResilientImage } from './ResilientImage';

interface CustomerFavoritesAndSettingsProps {
  favoriteProducts: Product[];
  favoriteReels: ProductReel[];
  merchantMap: Map<string, Merchant>;
  onOpenProduct: (product: Product) => void;
  onToggleProductLike: (productId: string) => void;
  onOpenReels: () => void;
  onBrowseMarket: () => void;
  onBack?: () => void;
}

export function CustomerFavoritesAndSettings({
  favoriteProducts,
  favoriteReels,
  merchantMap,
  onOpenProduct,
  onToggleProductLike,
  onOpenReels,
  onBrowseMarket,
  onBack,
}: CustomerFavoritesAndSettingsProps) {
  const [favTab, setFavTab] = useState<'products' | 'reels'>('products');
  const totalFavorites = favoriteProducts.length + favoriteReels.length;

  return (
    <div className="space-y-4">
      {onBack && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="account-subview-back-btn"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#11192C] border border-slate-200 dark:border-slate-800 hover:border-[#1D63D8] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-extrabold cursor-pointer transition-colors shadow-xs"
          >
            <ArrowRight className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
            <span>رجوع إلى حسابي</span>
          </button>
        </div>
      )}

      {/* Favorites Sub-Screen Card */}
      <div
        data-testid="customer-favorites-section"
        className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="shomali-section-title font-extrabold text-slate-900 dark:text-white">
                المفضلة
              </h3>
              <p className="shomali-subtext text-slate-500 dark:text-slate-400">
                {totalFavorites > 0
                  ? `${favoriteProducts.length} منتج · ${favoriteReels.length} ريلز أعجبتك`
                  : 'المنتجات والريلز التي تعجبك تحفظ هنا للوصول السريع'}
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="تصنيف المفضلة"
            className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={favTab === 'products'}
              data-testid="favorites-tab-products"
              onClick={() => setFavTab('products')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                favTab === 'products'
                  ? 'bg-white dark:bg-[#11192C] text-[#1D63D8] dark:text-[#60A5FA] shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              المنتجات ({favoriteProducts.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={favTab === 'reels'}
              data-testid="favorites-tab-reels"
              onClick={() => setFavTab('reels')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                favTab === 'reels'
                  ? 'bg-white dark:bg-[#11192C] text-[#1D63D8] dark:text-[#60A5FA] shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              الريلز ({favoriteReels.length})
            </button>
          </div>
        </div>

        {favTab === 'products' ? (
          favoriteProducts.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                لم تضف منتجات إلى المفضلة بعد. اضغط على القلب بجانب أي منتج لحفظه هنا.
              </p>
              <button
                type="button"
                onClick={onBrowseMarket}
                className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-950 text-[#1D63D8] dark:text-[#60A5FA] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Store className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تصفح السوق</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {favoriteProducts.map((product) => {
                const merchant = merchantMap.get(product.merchantId);
                return (
                  <div
                    key={product.id}
                    data-testid={`favorite-product-${product.id}`}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 flex items-center gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProduct(product)}
                      className="flex items-center gap-2.5 flex-1 min-w-0 text-right cursor-pointer"
                    >
                      <ResilientImage
                        src={product.image}
                        alt={product.name}
                        className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {product.name}
                        </span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {merchant?.storeName ?? 'متجر الشوملي'}
                        </span>
                        <span className="block text-xs font-black text-[#1D63D8] dark:text-[#60A5FA] font-mono-num mt-0.5">
                          {formatIQD(product.price)}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleProductLike(product.id)}
                      aria-label={`إزالة ${product.name} من المفضلة`}
                      className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Heart className="w-4 h-4 fill-rose-500" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )
        ) : favoriteReels.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              لا توجد مقاطع ريلز مفضلة بعد. استكشف عروض الفيديو وأضف ما يعجبك.
            </p>
            <button
              type="button"
              onClick={onOpenReels}
              className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-950 text-[#1D63D8] dark:text-[#60A5FA] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>مشاهدة الريلز</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {favoriteReels.map((reel) => {
              const merchant = merchantMap.get(reel.merchantId);
              return (
                <button
                  key={reel.id}
                  type="button"
                  data-testid={`favorite-reel-${reel.id}`}
                  onClick={onOpenReels}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-blue-300 dark:hover:border-blue-700 p-2.5 flex items-center gap-3 text-right cursor-pointer transition-colors"
                >
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center">
                    {reel.posterUrl ? (
                      <ResilientImage
                        src={reel.posterUrl}
                        alt={reel.caption}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Clapperboard className="w-5 h-5 text-white" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {reel.caption || 'عرض ريلز'}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {merchant?.storeName ?? 'متجر الشوملي'}
                    </span>
                  </div>
                  <ShoppingBag className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
