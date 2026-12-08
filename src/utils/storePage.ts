import type { Merchant, Product } from '../types/marketplace';
import { isProduceMerchant, isSupermarketMerchant } from './groceryListOrder';
import { sortProductsWithPinnedFirst } from './merchantDashboard';
import { isPharmacyMerchant } from './prescriptionOrder';
import { isInternalPreviewOrigin, resolvePublicShareBaseUrl } from './shareLinks';

export function filterStoreProducts(products: Product[], query: string): Product[] {
  const normalized = query.trim().toLowerCase();
  const matched = !normalized
    ? products
    : products.filter((product) => {
        const nameMatch = product.name.toLowerCase().includes(normalized);
        const descMatch = (product.description ?? '').toLowerCase().includes(normalized);
        return nameMatch || descMatch;
      });
  return sortProductsWithPinnedFirst(matched);
}

export function buildStoreSharePayload(
  merchant: Pick<Merchant, 'id' | 'storeName' | 'address'>,
  currentUrl?: string
): {
  title: string;
  text: string;
  url: string;
} {
  const baseUrl =
    currentUrl && !isInternalPreviewOrigin(currentUrl)
      ? currentUrl
      : resolvePublicShareBaseUrl(currentUrl).toString().replace(/\/$/, '');

  return {
    title: `${merchant.storeName} — شوملي مول`,
    text: `تسوّق من ${merchant.storeName} (${merchant.address}) عبر تطبيق شوملي مول`,
    url: baseUrl,
  };
}

export interface StoreQuickOrderBannerConfig {
  kind: 'market' | 'produce' | 'pharmacy';
  title: string;
  buttonLabel: string;
  testId: string;
}

export function getStoreQuickOrderBannerConfig(
  merchant: Pick<Merchant, 'category' | 'storeType' | 'storeName'>,
  availabilityOpen: boolean
): StoreQuickOrderBannerConfig | null {
  if (isSupermarketMerchant(merchant)) {
    return {
      kind: 'market',
      title: 'اكتب قائمة مشترياتك وأرسلها للمتجر',
      buttonLabel: availabilityOpen ? 'اكتب القائمة' : 'مغلق',
      testId: 'store-profile-market-list-btn',
    };
  }

  if (isProduceMerchant(merchant)) {
    return {
      kind: 'produce',
      title: 'اكتب قائمة مسواكك وأرسلها للمتجر',
      buttonLabel: availabilityOpen ? 'اكتب القائمة' : 'مغلق',
      testId: 'store-profile-grocery-list-btn',
    };
  }

  if (isPharmacyMerchant(merchant)) {
    return {
      kind: 'pharmacy',
      title: 'أرسل الوصفة الطبية (الروشتة) للصيدلية',
      buttonLabel: availabilityOpen ? 'أرسل الوصفة' : 'مغلق',
      testId: 'store-profile-prescription-btn',
    };
  }

  return null;
}
