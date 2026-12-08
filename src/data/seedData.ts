import type { AppState, CategoryItem } from '../types/marketplace';

export const IMAGES = {
  hero: '/src/assets/images/shomali_hero_market_1794694413834.jpg',
  grocer: '/src/assets/images/store_abu_ali_grocer_1794694413008.jpg',
  pharmacy: '/src/assets/images/store_shomali_pharmacy_1794694414287.jpg',
  grill: '/src/assets/images/food_iraqi_grill_1794694415070.jpg',
  mobiles: '/src/assets/images/tech_smartphone_shop_1794694415460.jpg',
  courier: '/src/assets/images/avatar_courier_ali_1794694416048.jpg',
};

export const IMAGE_PRESETS = [
  { label: 'خضار وفواكه طازجة', url: IMAGES.grocer },
  { label: 'أدوية ومنتجات صيدلية', url: IMAGES.pharmacy },
  { label: 'مشويات ومطعم عراقي', url: IMAGES.grill },
  { label: 'منتجات وأكلات منزلية', url: IMAGES.grill },
  { label: 'الإلكترونيات والأجهزة', url: IMAGES.mobiles },
  { label: 'كوزمتك وعناية بالبشرة', url: IMAGES.pharmacy },
  { label: 'سوبر ماركت ومواد غذائية', url: IMAGES.grocer },
  { label: 'سوق الشوملي العام', url: IMAGES.hero },
];

export const CATEGORIES: CategoryItem[] = [
  { id: 'all', label: 'الكل' },
  { id: 'restaurants', label: 'مطاعم' },
  { id: 'homemade', label: 'منزلي' },
  { id: 'supermarket', label: 'ماركت' },
  { id: 'pharmacy', label: 'صيدلية' },
  { id: 'sweets', label: 'حلويات' },
  { id: 'produce', label: 'البقالة' },
  { id: 'cosmetics', label: 'كوزمتك' },
  { id: 'clothing', label: 'ملابس' },
  { id: 'mobiles', label: 'الإلكترونيات' },
];

export const SHOMALI_NEIGHBORHOODS = [
  'السوق الكبير - مركز الشوملي',
  'حي الحسين',
  'حي المعلمين',
  'حي العسكري',
  'طريق الحلة - الشوملي',
  'منطقة الجسر',
];

/**
 * Production initial state — completely empty with zero mock stores, products,
 * orders, reviews, reels, or demo accounts. Live data is hydrated strictly from Supabase.
 */
export function createEmptyAppState(): AppState {
  return {
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    customers: [],
    merchants: [],
    products: [],
    couriers: [],
    orders: [],
    adminWalletBalance: 0,
    dailyCommissionLog: [],
    productReviews: [],
    productReels: [],
    reelLikes: [],
    productLikes: [],
    pushNotifications: [],
    settlementHistory: [],
    courierWithdrawalRequests: [],
    settings: {
      deliveryFee: 1000,
      extraKmFee: 250,
      maxDeliveryFee: 5000,
      maxCoverageKm: 20,
      deliveryAppSharePercent: 20,
      courierDebtLimitIqd: 150_000,
      pricingSchemaVersion: 2,
      supportPhone1: '07748061798',
      supportPhone2: '07712864979',
      isAppPaused: false,
      autoApproveMerchants: false,
      adminCredentials: undefined,
    },
    todayVisitors: 0,
  };
}

export const createInitialAppState = createEmptyAppState;
