export type UserRole = 'start' | 'customer' | 'merchant' | 'courier' | 'admin';

export type CustomerTab = 'market' | 'reels' | 'cart' | 'account';

export type CategoryId =
  | 'all'
  | 'restaurants'
  | 'homemade'
  | 'supermarket'
  | 'pharmacy'
  | 'sweets'
  | 'produce'
  | 'cosmetics'
  | 'clothing'
  | 'mobiles';

export type ClothingSubCategory = 'men' | 'women' | 'kids';

export type ClothingSubCategoryFilter = 'all' | ClothingSubCategory;

export type MerchantStatus = 'approved' | 'pending' | 'rejected' | 'blocked';

export type CourierStatus = 'approved' | 'pending' | 'rejected' | 'blocked';

export type SettlementCycle = 'daily' | 'weekly';

export interface SettlementRecord {
  id: string;
  accountType: 'merchant' | 'courier';
  accountId: string;
  accountName: string;
  cycle: SettlementCycle;
  amount: number;
  remainingBalance?: number;
  cashCollectedAmount?: number;
  deliveryWagesDeducted?: number;
  adminHandoverAmount?: number;
  settledAt: number;
  dateKey: string;
}

export type WithdrawalRequestStatus = 'pending' | 'approved' | 'rejected';

export type WithdrawalPayoutMethod = 'cash_office';

export interface CourierWithdrawalRequest {
  id: string;
  courierId: string;
  courierName: string;
  courierPhone: string;
  amount: number;
  method: WithdrawalPayoutMethod;
  destinationNote?: string;
  status: WithdrawalRequestStatus;
  requestedAt: number;
  processedAt?: number;
  dateKey: string;
}

export type OrderTrackingStep =
  | 'pending_courier'
  | 'at_store'
  | 'on_the_way'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'cash';

export interface CategoryItem {
  id: CategoryId;
  label: string;
}

export interface GeoCoordinates {
  lat: number;
  lng: number;
  accuracyMeters?: number;
}

export interface CustomerSavedAddress {
  id: string;
  label: string;
  address: string;
  coords?: GeoCoordinates;
}

export interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  accessCode?: string;
  address: string;
  streetName?: string;
  landmark?: string;
  backupPhone?: string;
  coords?: GeoCoordinates;
  bio?: string;
  savedAddresses?: CustomerSavedAddress[];
  activeAddressId?: string;
}

export interface StoreWorkingHours {
  openTime: string;
  closeTime: string;
  autoSchedule?: boolean;
}

export type MerchantBillingPlanType = 'subscription' | 'commission';

export interface Merchant {
  id: string;
  storeName: string;
  ownerName: string;
  phone: string;
  accessCode?: string;
  storeType?: string;
  category: Exclude<CategoryId, 'all'>;
  image: string;
  status: MerchantStatus;
  rating: number;
  ratingCount: number;
  walletBalance: number;
  todaySales: number;
  address: string;
  coords?: GeoCoordinates;
  bio?: string;
  isOpen?: boolean;
  workingHours?: StoreWorkingHours;
  settlementCycle?: SettlementCycle;
  lastSettledAt?: number;
  isVerified?: boolean;
  commissionRatePercent?: number;
  billingPlan?: MerchantBillingPlanType;
  subscriptionStartedAt?: number;
  subscriptionExpiresAt?: number;
  submittedAt?: number;
  reviewedAt?: number;
  rejectionReason?: string;
  storePhotos?: string[];
}

export interface Product {
  id: string;
  merchantId: string;
  name: string;
  price: number;
  category: Exclude<CategoryId, 'all'>;
  subCategory?: ClothingSubCategory;
  image: string;
  images?: string[];
  videoUrl?: string;
  videoDurationSec?: number;
  description?: string;
  isAvailable?: boolean;
  isPinned?: boolean;
  createdAt?: number;
}

export interface CartItem {
  id: string;
  sourceType: 'product';
  sourceId: string;
  merchantId: string;
  name: string;
  price: number;
  image: string;
  quantity: number;
}

export interface Courier {
  id: string;
  name: string;
  phone: string;
  accessCode?: string;
  image: string;
  vehicleInfo?: string;
  plateNumber?: string;
  residenceAddress?: string;
  nationalIdFrontImage?: string;
  nationalIdBackImage?: string;
  residenceCardImage?: string;
  residenceCardBackImage?: string;
  zone?: string;
  zones?: string[];
  isAvailable?: boolean;
  currentCoords?: GeoCoordinates;
  rating: number;
  ratingCount: number;
  deliveriesCount: number;
  walletBalance: number;
  collectedCashTotal?: number;
  deliveryWagesTaken?: number;
  cashDueToAdmin?: number;
  status?: CourierStatus;
  isBlocked: boolean;
  settlementCycle?: SettlementCycle;
  lastSettledAt?: number;
  submittedAt?: number;
  reviewedAt?: number;
  rejectionReason?: string;
}

export interface OrderItem {
  productId?: string;
  name: string;
  price: number;
  quantity: number;
  image: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  merchantId: string;
  orderId: string;
  customerName: string;
  rating: number;
  comment: string;
  createdAt: number;
}

export interface ProductReel {
  id: string;
  merchantId: string;
  productId: string | null;
  videoUrl: string;
  posterUrl?: string;
  caption: string;
  durationSeconds: number;
  createdAt: number;
}

export interface ReelLike {
  id: string;
  reelId: string;
  userId: string;
  createdAt: number;
}

export interface ProductLike {
  id: string;
  productId: string;
  userId: string;
  createdAt: number;
}

export interface Order {
  id: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerCoords?: GeoCoordinates;
  buyerMerchantId?: string;
  buyerCourierId?: string;
  merchantId: string;
  merchantName: string;
  courierId: string | null;
  courierName?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  courierShare: number;
  appCommission: number;
  deliveryAppCommission?: number;
  distanceKm?: number;
  merchantBillingPlan?: MerchantBillingPlanType;
  total: number;
  paymentMethod: PaymentMethod;
  status: OrderTrackingStep;
  createdAt: number;
  dateKey: string;
  merchantConfirmed?: boolean;
  merchantRated?: number;
  courierRated?: number;
  settled?: boolean;
  courierAdminSettled?: boolean;
  orderType?: 'standard' | 'prescription' | 'grocery_list' | 'market_list' | 'external';
  isExternal?: boolean;
  isPrepaidToMerchant?: boolean;
  externalNotes?: string;
  prescriptionImage?: string;
  prescriptionNotes?: string;
  groceryListText?: string;
  prescriptionApprovalStatus?: PrescriptionApprovalStatus;
  cancellationReason?: string;
  cancelledAt?: number;
  cancelledBy?: 'customer' | 'admin' | 'merchant' | 'courier';
  /** Courier IDs who declined this order during busy-mode targeted dispatch */
  rejectedCourierIds?: string[];
  /** Currently targeted courier ID when all online couriers are busy */
  dispatchTargetCourierId?: string | null;
  /** Epoch ms timestamp when the current 60-second targeted offer started */
  dispatchOfferStartedAt?: number;
}

export type PrescriptionApprovalStatus =
  | 'pending_pricing'
  | 'pending_customer'
  | 'approved'
  | 'rejected';

export interface DailyCommissionRow {
  dateKey: string;
  label: string;
  deliveries: number;
  earnings: number;
}

export interface AdminCredentials {
  email: string;
  phone: string;
  password: string;
}

export interface AdminSettings {
  /** Base delivery fee covering 0..3 km (default: 1,000 IQD) */
  deliveryFee: number;
  /** Additional fee per extra 1 km beyond 3 km (default: 250 IQD) */
  extraKmFee?: number;
  /** Maximum delivery fee ceiling within coverage range (default: 5,000 IQD) */
  maxDeliveryFee?: number;
  /** Maximum allowed delivery coverage distance in km (default: 20 km) */
  maxCoverageKm?: number;
  /** App share percentage of the delivery fee (default: 20%; courier receives remaining 80%) */
  deliveryAppSharePercent?: number;
  /** Maximum unpaid debt a courier can accumulate before settlement (default: 150,000 IQD) */
  courierDebtLimitIqd?: number;
  /** Version tag ensuring legacy cached pricing (1250/1000/250) is never loaded */
  pricingSchemaVersion?: number;
  supportPhone1?: string;
  supportPhone2?: string;
  isAppPaused: boolean;
  /** When true, new valid merchant registrations are approved & activated immediately */
  autoApproveMerchants?: boolean;
  adminCredentials?: AdminCredentials;
}

export type NotificationTone = 'info' | 'active' | 'success' | 'danger';
export type PushNotificationChannel =
  | 'simulated_push'
  | 'browser_push'
  | 'onesignal_push'
  | 'in_app_fallback';

export interface PushNotificationEntry {
  id: string;
  orderId: string;
  merchantName: string;
  prevStatus: OrderTrackingStep;
  nextStatus: OrderTrackingStep;
  statusLabel: string;
  title: string;
  message: string;
  tone: NotificationTone;
  createdAt: number;
  isRead: boolean;
  channel: PushNotificationChannel;
  recipientRole?: 'customer' | 'merchant' | 'courier' | 'admin';
  recipientUserId?: string;
}

export interface AppState {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerCoords?: GeoCoordinates;
  customers: CustomerProfile[];
  merchants: Merchant[];
  products: Product[];
  couriers: Courier[];
  orders: Order[];
  adminWalletBalance: number;
  dailyCommissionLog: DailyCommissionRow[];
  productReviews: ProductReview[];
  productReels?: ProductReel[];
  reelLikes?: ReelLike[];
  productLikes?: ProductLike[];
  pushNotifications: PushNotificationEntry[];
  settlementHistory: SettlementRecord[];
  courierWithdrawalRequests: CourierWithdrawalRequest[];
  settings: AdminSettings;
  todayVisitors: number;
}
