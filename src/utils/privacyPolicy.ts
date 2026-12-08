export const PRIVACY_POLICY_TITLE = 'سياسة الخصوصية - شوملي مول';

export const PRIVACY_POLICY_CONSENT_LABEL = 'اوافق على سياسة الخصوصية وشروط التطبيق';

export const PRIVACY_POLICY_LINK_LABEL = 'اضغط لقراءة السياسة';

export const PRIVACY_POLICY_LAST_UPDATED = '24-11-2026';

export const PRIVACY_POLICY_POINTS = [
  'نجمع فقط: الاسم، رقم الهاتف، العنوان، وموقع التوصيل لتنفيذ الطلب فقط.',
  'لا نبيع ارقام الزبائن ولا التجار ولا المندوبين لاي طرف ثالث.',
  'رقم هاتف الزبون يظهر فقط للمندوب المسؤول عن طلبه، ويختفي بعد انتهاء الطلب.',
  'رقم هاتف التاجر لا يظهر للزبائن، التواصل يكون عن طريق التطبيق فقط.',
  'يحق لاي مستخدم طلب حذف حسابه وبياناته بالتواصل مع ادارة التطبيق.',
  'الدفع حالياً كاش عند التوصيل فقط.',
  'باستخدامك التطبيق انت توافق على هذه السياسة.',
] as const;

export type PrivacyPolicyLanguage = 'ar' | 'en';

export type PrivacySectionIconKey =
  | 'info'
  | 'database'
  | 'settings'
  | 'share'
  | 'lock'
  | 'mapPin'
  | 'cookie'
  | 'userCheck'
  | 'bell'
  | 'trash';

export interface PrivacyPolicySection {
  id: number;
  icon: PrivacySectionIconKey;
  title: string;
  paragraphs?: readonly string[];
  bullets?: readonly string[];
  closingNote?: string;
  tone?: 'default' | 'danger';
}

export interface PrivacyPolicyDocument {
  lang: PrivacyPolicyLanguage;
  dir: 'rtl' | 'ltr';
  pageTitle: string;
  backLabel: string;
  languageSwitchAriaLabel: string;
  heroTitle: string;
  heroSubtitle: string;
  lastUpdatedPrefix: string;
  lastUpdatedLabel: string;
  sections: readonly PrivacyPolicySection[];
  copyright: string;
}

export const PRIVACY_POLICY_CONTENT: Record<PrivacyPolicyLanguage, PrivacyPolicyDocument> = {
  ar: {
    lang: 'ar',
    dir: 'rtl',
    pageTitle: 'سياسة الخصوصية',
    backLabel: 'رجوع',
    languageSwitchAriaLabel: 'تبديل اللغة إلى الإنجليزية',
    heroTitle: 'خصوصيتك أولويتنا',
    heroSubtitle: 'نحن نحمي بياناتك ونستخدمها فقط لتحسين تجربتك في شوملي مول.',
    lastUpdatedPrefix: 'آخر تحديث:',
    lastUpdatedLabel: `آخر تحديث: ${PRIVACY_POLICY_LAST_UPDATED}`,
    sections: [
      {
        id: 1,
        icon: 'info',
        title: '١. مقدمة',
        paragraphs: [
          'مرحباً بك في شوملي مول. نحن نحترم خصوصيتك وملتزمون بحماية معلوماتك الشخصية.',
          'توضح هذه السياسة كيفية جمع واستخدام وحماية بياناتك عند استخدامك لتطبيق شوملي مول.',
          'باستخدامك للتطبيق، فإنك توافق على استخدام خدمات السحابة وقواعد البيانات والمصادقة المعتمدة لتشغيل التطبيق، وأنك توافق على هذه السياسة.',
        ],
      },
      {
        id: 2,
        icon: 'database',
        title: '٢. المعلومات التي نجمعها',
        paragraphs: ['قد نجمع المعلومات التالية:'],
        bullets: [
          'الاسم الكامل',
          'رقم الهاتف',
          'عنوان التوصيل',
          'الموقع الجغرافي (فقط بإذنك)',
          'معلومات الحساب',
          'سجل الطلبات',
          'معلومات الدفع (إن توفرت)',
        ],
      },
      {
        id: 3,
        icon: 'settings',
        title: '٣. كيف نستخدم معلوماتك',
        paragraphs: ['نستخدم المعلومات التي نجمعها فقط للأغراض التالية:'],
        bullets: [
          'إنشاء وإدارة حسابات المستخدمين',
          'معالجة طلبات العملاء',
          'توصيل الطلبات',
          'تحسين أداء التطبيق',
          'خدمة العملاء والدعم',
          'إرسال إشعارات حالة الطلب',
          'إرسال العروض والترويجات (عندما يكون ذلك منطبقاً)',
        ],
      },
      {
        id: 4,
        icon: 'share',
        title: '٤. مشاركة المعلومات',
        paragraphs: ['لا نقوم أبداً ببيع معلوماتك الشخصية.', 'قد نشارك المعلومات فقط مع:'],
        bullets: [
          'المتاجر التي تُحضّر طلباتك',
          'مندوبي التوصيل الذين ينفذون عمليات التوصيل',
          'الجهات الحكومية عندما يتطلب ذلك القانون',
        ],
      },
      {
        id: 5,
        icon: 'lock',
        title: '٥. حماية البيانات',
        paragraphs: ['نحمي معلوماتك باستخدام:'],
        bullets: [
          'تشفير كلمات المرور',
          'اتصالات HTTPS آمنة',
          'خوادم محمية',
          'وصول إداري مقيد',
          'معايير أمان حديثة',
        ],
      },
      {
        id: 6,
        icon: 'mapPin',
        title: '٦. إذن الموقع الجغرافي',
        paragraphs: ['نستخدم إذن الموقع الجغرافي فقط من أجل:'],
        bullets: [
          'تحديد عناوين التوصيل',
          'عرض المتاجر القريبة منك في الشوملي',
          'تحسين دقة التوصيل',
        ],
        closingNote: 'يتم طلب الوصول إلى الموقع فقط بعد الحصول على إذنك الصريح.',
      },
      {
        id: 7,
        icon: 'cookie',
        title: '٧. ملفات تعريف الارتباط والتقنيات المشابهة',
        paragraphs: [
          'قد يستخدم التطبيق ملفات تعريف الارتباط أو تقنيات مشابهة لتحسين الأداء وتعزيز تجربة المستخدم.',
        ],
      },
      {
        id: 8,
        icon: 'userCheck',
        title: '٨. حقوق المستخدم',
        paragraphs: ['لديك الحق في:'],
        bullets: [
          'الاطلاع على معلوماتك الشخصية',
          'تحديث معلومات حسابك',
          'طلب حذف حسابك',
          'التواصل مع خدمة العملاء بخصوص الخصوصية',
        ],
      },
      {
        id: 9,
        icon: 'bell',
        title: '٩. تحديثات سياسة الخصوصية',
        paragraphs: [
          'قد يتم تحديث هذه السياسة بشكل دوري. سيتم إشعارك داخل التطبيق عند إجراء تغييرات جوهرية.',
        ],
      },
      {
        id: 10,
        icon: 'trash',
        title: '١٠. حذف الحساب وبيانات المستخدم',
        paragraphs: [
          'نحن نحترم خصوصيتك بشكل كامل؛ لذلك نوفر لك حرية التحكم التامة بحسابك. يمكنك في أي وقت اختيار "حذف الحساب" من إعدادات حسابك، وسيقوم النظام فوراً وبشكل نهائي بحذف جميع بياناتك الشخصية، معلومات الاتصال، وسجل نشاطك من قواعد بياناتنا لضمان أمان خصوصيتك.',
        ],
        closingNote:
          'بمجرد تأكيد عملية الحذف، لا يمكن استرجاع الحساب أو البيانات المحذوفة، لذا تأكد من رغبتك النهائية قبل المتابعة.',
        tone: 'danger',
      },
    ],
    copyright: '© 2026 شوملي مول - Shomali Mall. جميع الحقوق محفوظة.',
  },
  en: {
    lang: 'en',
    dir: 'ltr',
    pageTitle: 'Privacy Policy',
    backLabel: 'Back',
    languageSwitchAriaLabel: 'Switch language to Arabic',
    heroTitle: 'Your Privacy Is Our Priority',
    heroSubtitle:
      'We protect your data and use it solely to improve your experience on Shomali Mall.',
    lastUpdatedPrefix: 'Last Updated:',
    lastUpdatedLabel: `Last Updated: ${PRIVACY_POLICY_LAST_UPDATED}`,
    sections: [
      {
        id: 1,
        icon: 'info',
        title: '1. Introduction',
        paragraphs: [
          'Welcome to Shomali Mall. We respect your privacy and are committed to protecting your personal information.',
          'This policy explains how we collect, use, and safeguard your data when you use the Shomali Mall application.',
          'By using the application, you consent to the use of approved cloud, database, and authentication services to operate the app, and you agree to this policy.',
        ],
      },
      {
        id: 2,
        icon: 'database',
        title: '2. Information We Collect',
        paragraphs: ['We may collect the following information:'],
        bullets: [
          'Full name',
          'Phone number',
          'Delivery address',
          'Geographic location (only with your permission)',
          'Account information',
          'Order history',
          'Payment information (if available)',
        ],
      },
      {
        id: 3,
        icon: 'settings',
        title: '3. How We Use Your Information',
        paragraphs: ['We use the information we collect only for the following purposes:'],
        bullets: [
          'Creating and managing user accounts',
          'Processing customer orders',
          'Delivering orders',
          'Improving application performance',
          'Customer service and support',
          'Sending order status notifications',
          'Sending offers and promotions (where applicable)',
        ],
      },
      {
        id: 4,
        icon: 'share',
        title: '4. Sharing of Information',
        paragraphs: [
          'We never sell your personal information.',
          'We may share information only with:',
        ],
        bullets: [
          'Stores preparing your orders',
          'Delivery couriers fulfilling your deliveries',
          'Government authorities when required by law',
        ],
      },
      {
        id: 5,
        icon: 'lock',
        title: '5. Data Protection',
        paragraphs: ['We protect your information using:'],
        bullets: [
          'Password encryption',
          'Secure HTTPS connections',
          'Protected servers',
          'Restricted administrative access',
          'Modern security standards',
        ],
      },
      {
        id: 6,
        icon: 'mapPin',
        title: '6. Location Permission',
        paragraphs: ['We use location permission solely to:'],
        bullets: [
          'Pinpoint delivery addresses',
          'Display nearby stores in Al-Shomali',
          'Improve delivery accuracy',
        ],
        closingNote:
          'Location access is requested only after obtaining your explicit permission.',
      },
      {
        id: 7,
        icon: 'cookie',
        title: '7. Cookies & Similar Technologies',
        paragraphs: [
          'The application may use cookies or similar technologies to improve performance and enhance user experience.',
        ],
      },
      {
        id: 8,
        icon: 'userCheck',
        title: '8. User Rights',
        paragraphs: ['You have the right to:'],
        bullets: [
          'View your personal information',
          'Update your account information',
          'Request deletion of your account',
          'Contact customer support regarding privacy',
        ],
      },
      {
        id: 9,
        icon: 'bell',
        title: '9. Privacy Policy Updates',
        paragraphs: [
          'This policy may be updated periodically. You will be notified inside the app when material changes are made.',
        ],
      },
      {
        id: 10,
        icon: 'trash',
        title: '10. Account & User Data Deletion',
        paragraphs: [
          'We fully respect your privacy and give you complete control over your account. You can choose "Delete Account" from your account settings at any time, and the system will immediately and permanently remove all your personal data, contact details, and activity history from our databases to safeguard your privacy.',
        ],
        closingNote:
          'Once deletion is confirmed, the account and deleted data cannot be recovered, so please be certain before proceeding.',
        tone: 'danger',
      },
    ],
    copyright: '© 2026 Shomali Mall. All rights reserved.',
  },
};

export function isCourierAllowedToViewCustomerPhone(
  order: { courierId: string | null; status: string },
  currentCourierId: string
): boolean {
  if (!order.courierId || order.courierId !== currentCourierId) return false;
  return order.status !== 'delivered' && order.status !== 'cancelled';
}
