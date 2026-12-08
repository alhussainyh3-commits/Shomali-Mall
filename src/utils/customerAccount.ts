import type {
  CustomerProfile,
  CustomerSavedAddress,
  Order,
  Product,
  ProductLike,
  ProductReel,
  ReelLike,
} from '../types/marketplace';
import { isValidIraqiPhone, normalizeDigits } from './cards';
import { getCustomerOrdersForDisplay, isOrderActiveForTracking } from './customerOrders';

export interface CustomerNotificationPreferences {
  orderStatusAlerts: boolean;
  offersAndReelsAlerts: boolean;
}

const CUSTOMER_NOTIF_PREFS_KEY = 'shomali_customer_notif_prefs_v1';

export const DEFAULT_CUSTOMER_NOTIFICATION_PREFS: CustomerNotificationPreferences = {
  orderStatusAlerts: true,
  offersAndReelsAlerts: true,
};

export const CUSTOMER_BIO_MAX_LENGTH = 120;

/**
 * Normalizes and clamps a customer's optional profile bio to at most 120 characters.
 */
export function sanitizeCustomerBio(raw: string | undefined | null): string | undefined {
  const normalized = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!normalized) return undefined;
  return normalized.slice(0, CUSTOMER_BIO_MAX_LENGTH);
}

/**
 * Strips raw GPS coordinate fragments (e.g. "(32.3237, 44.9295)", "· موقعي الحالي (32.2931, 44.8595)",
 * "موقعي الحالي GPS (33.3152, 44.3661)") from a customer address so only human-readable
 * neighborhood and street text is displayed in the UI.
 */
export function formatCleanCustomerAddress(rawAddress: string | undefined | null): string {
  const input = (rawAddress ?? '').trim();
  if (!input) {
    return 'قضاء الشوملي';
  }

  let cleaned = input
    // Remove parenthesized decimal coordinate pairs in either lat/lng or lng/lat order
    .replace(/\(\s*-?\d{1,3}\.\d+\s*[,،]\s*-?\d{1,3}\.\d+\s*\)/g, '')
    // Remove bare inline coordinate pairs if present without parentheses
    .replace(/-?\d{1,3}\.\d{3,}\s*[,،]\s*-?\d{1,3}\.\d{3,}/g, '')
    // Remove GPS suffixes left behind after stripping coordinates
    .replace(/[·\-–—]?\s*موقعي الحالي\s*GPS\s*/gi, '')
    .replace(/[·\-–—]\s*موقعي الحالي\s*$/g, '')
    .replace(/\bGPS\b/gi, '')
    // Clean redundant separators/whitespace
    .replace(/\s*[·\-–—]\s*$/g, '')
    .replace(/^\s*[·\-–—]\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned || cleaned === 'موقعي الحالي') {
    return 'قضاء الشوملي · موقعي الحالي';
  }

  return cleaned;
}

/**
 * Partitions a customer's own orders into:
 * - current: in-progress orders (pending pricing, awaiting approval, pending courier, at store, on the way)
 * - previous: delivered or cancelled orders
 */
export function partitionCustomerOrders(orders: Order[]): {
  current: Order[];
  previous: Order[];
} {
  const customerOrders = getCustomerOrdersForDisplay(orders);
  const current: Order[] = [];
  const previous: Order[] = [];

  for (const order of customerOrders) {
    if (isOrderActiveForTracking(order)) {
      current.push(order);
    } else {
      previous.push(order);
    }
  }

  return { current, previous };
}

export interface OrderRatingSummary {
  isRated: boolean;
  averageRating: number | null;
  displayLabel: string | null;
}

/**
 * Computes whether a delivered order has already been rated and returns a concise
 * badge label such as "تم التقييم ★ 5" or "تم التقييم ★ 4.5".
 */
export function getOrderRatingSummary(
  order: Pick<Order, 'merchantRated' | 'courierRated'>
): OrderRatingSummary {
  const ratings: number[] = [];
  if (typeof order.merchantRated === 'number' && order.merchantRated > 0) {
    ratings.push(order.merchantRated);
  }
  if (typeof order.courierRated === 'number' && order.courierRated > 0) {
    ratings.push(order.courierRated);
  }

  if (ratings.length === 0) {
    return {
      isRated: false,
      averageRating: null,
      displayLabel: null,
    };
  }

  const avgRaw = ratings.reduce((sum, r) => sum + r, 0) / ratings.length;
  const rounded = Number.isInteger(avgRaw) ? avgRaw : Number(avgRaw.toFixed(1));
  return {
    isRated: true,
    averageRating: rounded,
    displayLabel: `تم التقييم ★ ${rounded}`,
  };
}

/**
 * Resolves a customer's saved addresses list, seeding the primary address as "المنزل"
 * if no saved addresses have been explicitly stored yet.
 */
export function resolveCustomerSavedAddresses(
  customer: Pick<CustomerProfile, 'address' | 'coords' | 'savedAddresses'> | undefined,
  fallbackAddress: string
): CustomerSavedAddress[] {
  const existing = customer?.savedAddresses ?? [];
  if (existing.length > 0) {
    return existing.map((item) => ({
      ...item,
      address: formatCleanCustomerAddress(item.address),
    }));
  }

  const primary = formatCleanCustomerAddress(customer?.address || fallbackAddress);
  return [
    {
      id: 'addr-home-default',
      label: 'المنزل',
      address: primary,
      coords: customer?.coords,
    },
  ];
}

export function validateCustomerProfileEdit(input: {
  name: string;
  phone: string;
  backupPhone?: string;
  address: string;
}): { ok: boolean; error?: string; normalizedPhone?: string; cleanAddress?: string } {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    return { ok: false, error: 'يرجى إدخال الاسم الكامل (حرفين على الأقل).' };
  }

  const normalizedPhone = normalizeDigits(input.phone).replace(/\D/g, '');
  if (!isValidIraqiPhone(normalizedPhone)) {
    return { ok: false, error: 'يرجى إدخال رقم هاتف عراقي صحيح يبدأ بـ 07.' };
  }

  const cleanBackup = (input.backupPhone ?? '').trim();
  if (cleanBackup && !isValidIraqiPhone(normalizeDigits(cleanBackup).replace(/\D/g, ''))) {
    return { ok: false, error: 'الرقم الاحتياطي غير صحيح — أدخل رقماً يبدأ بـ 07 أو اتركه فارغاً.' };
  }

  const cleanAddress = formatCleanCustomerAddress(input.address);
  if (cleanAddress.length < 3) {
    return { ok: false, error: 'يرجى إدخال عنوان التوصيل داخل قضاء الشوملي.' };
  }

  return {
    ok: true,
    normalizedPhone,
    cleanAddress,
  };
}

export function getCustomerFavorites(params: {
  products: Product[];
  productLikes?: ProductLike[];
  productReels?: ProductReel[];
  reelLikes?: ReelLike[];
  userId: string;
}): {
  favoriteProducts: Product[];
  favoriteReels: ProductReel[];
  totalCount: number;
} {
  const { products, productLikes = [], productReels = [], reelLikes = [], userId } = params;
  const likedProductIds = new Set(
    productLikes.filter((like) => like.userId === userId).map((like) => like.productId)
  );
  const likedReelIds = new Set(
    reelLikes.filter((like) => like.userId === userId).map((like) => like.reelId)
  );

  const favoriteProducts = products.filter((p) => likedProductIds.has(p.id));
  const favoriteReels = productReels.filter((r) => likedReelIds.has(r.id));

  return {
    favoriteProducts,
    favoriteReels,
    totalCount: favoriteProducts.length + favoriteReels.length,
  };
}

/**
 * Re-attributes product and reel likes from a previous userId (e.g. guest session or previous phone)
 * to a target userId while deduplicating existing likes.
 */
export function migrateUserLikes(params: {
  productLikes?: ProductLike[];
  reelLikes?: ReelLike[];
  fromUserId: string;
  toUserId: string;
}): {
  productLikes: ProductLike[];
  reelLikes: ReelLike[];
} {
  const { productLikes = [], reelLikes = [], fromUserId, toUserId } = params;
  if (!fromUserId || !toUserId || fromUserId === toUserId) {
    return { productLikes, reelLikes };
  }

  const existingProductIds = new Set(
    productLikes.filter((l) => l.userId === toUserId).map((l) => l.productId)
  );
  const nextProductLikes: ProductLike[] = [];
  for (const like of productLikes) {
    if (like.userId === fromUserId) {
      if (existingProductIds.has(like.productId)) {
        continue;
      }
      existingProductIds.add(like.productId);
      nextProductLikes.push({
        ...like,
        id: `${like.productId}::${toUserId}`,
        userId: toUserId,
      });
    } else {
      nextProductLikes.push(like);
    }
  }

  const existingReelIds = new Set(
    reelLikes.filter((l) => l.userId === toUserId).map((l) => l.reelId)
  );
  const nextReelLikes: ReelLike[] = [];
  for (const like of reelLikes) {
    if (like.userId === fromUserId) {
      if (existingReelIds.has(like.reelId)) {
        continue;
      }
      existingReelIds.add(like.reelId);
      nextReelLikes.push({
        ...like,
        id: `${like.reelId}::${toUserId}`,
        userId: toUserId,
      });
    } else {
      nextReelLikes.push(like);
    }
  }

  return {
    productLikes: nextProductLikes,
    reelLikes: nextReelLikes,
  };
}

export function loadCustomerNotificationPrefs(): CustomerNotificationPreferences {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_NOTIF_PREFS_KEY);
    if (!raw) return DEFAULT_CUSTOMER_NOTIFICATION_PREFS;
    const parsed = JSON.parse(raw);
    return {
      orderStatusAlerts:
        typeof parsed?.orderStatusAlerts === 'boolean' ? parsed.orderStatusAlerts : true,
      offersAndReelsAlerts:
        typeof parsed?.offersAndReelsAlerts === 'boolean' ? parsed.offersAndReelsAlerts : true,
    };
  } catch {
    return DEFAULT_CUSTOMER_NOTIFICATION_PREFS;
  }
}

export function saveCustomerNotificationPrefs(prefs: CustomerNotificationPreferences): void {
  try {
    window.localStorage.setItem(CUSTOMER_NOTIF_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota restrictions
  }
}
