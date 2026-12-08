export const TERMS_AND_CONDITIONS_TITLE = 'الشروط والأحكام - شوملي مول';

export const TERMS_LAST_UPDATED = '24-11-2026';

export type TermsLanguage = 'ar' | 'en';

export type TermsSectionIconKey =
  | 'info'
  | 'userPlus'
  | 'smartphone'
  | 'truck'
  | 'wallet'
  | 'rotateCcw'
  | 'handshake'
  | 'shieldCheck'
  | 'ban'
  | 'refreshCw';

export interface TermsSection {
  id: number;
  icon: TermsSectionIconKey;
  title: string;
  paragraphs?: readonly string[];
  bullets?: readonly string[];
  closingNote?: string;
  tone?: 'default' | 'warning';
}

export interface TermsDocument {
  lang: TermsLanguage;
  dir: 'rtl' | 'ltr';
  pageTitle: string;
  backLabel: string;
  languageSwitchAriaLabel: string;
  heroTitle: string;
  heroSubtitle: string;
  lastUpdatedPrefix: string;
  lastUpdatedLabel: string;
  sections: readonly TermsSection[];
  copyright: string;
}

export const TERMS_AND_CONDITIONS_CONTENT: Record<TermsLanguage, TermsDocument> = {
  ar: {
    lang: 'ar',
    dir: 'rtl',
    pageTitle: 'الشروط والأحكام',
    backLabel: 'رجوع',
    languageSwitchAriaLabel: 'تبديل اللغة إلى الإنجليزية',
    heroTitle: 'شروط استخدام شوملي مول',
    heroSubtitle: 'باستخدامك للتطبيق، فإنك توافق على القواعد والمسؤوليات التالية.',
    lastUpdatedPrefix: 'آخر تحديث:',
    lastUpdatedLabel: `آخر تحديث: ${TERMS_LAST_UPDATED}`,
    sections: [
      {
        id: 1,
        icon: 'info',
        title: '١. مقدمة',
        paragraphs: [
          'مرحباً بك في شوملي مول.',
          'باستخدامك لتطبيق شوملي مول، فإنك توافق على هذه الشروط والأحكام.',
          'يُرجى قراءة هذه الشروط بعناية قبل استخدام التطبيق أو إنشاء حساب.',
        ],
      },
      {
        id: 2,
        icon: 'userPlus',
        title: '٢. تسجيل الحساب',
        paragraphs: [
          'يجب على المستخدمين تقديم معلومات دقيقة وكاملة عند إنشاء الحساب.',
          'المستخدم مسؤول عن الحفاظ على سرية حسابه وكلمة المرور.',
          'المستخدم مسؤول عن جميع الأنشطة التي تتم عبر حسابه.',
        ],
      },
      {
        id: 3,
        icon: 'smartphone',
        title: '٣. استخدام التطبيق',
        paragraphs: ['يوافق المستخدم على:'],
        bullets: [
          'استخدام التطبيق للأغراض القانونية فقط',
          'عدم إساءة استخدام التطبيق أو محاولة اختراقه',
          'عدم إنشاء حسابات مزيفة',
          'عدم تقديم معلومات خاطئة أو مضللة',
        ],
      },
      {
        id: 4,
        icon: 'truck',
        title: '٤. الطلبات والتوصيل',
        paragraphs: [
          'تخضع الطلبات لتوفر المنتجات.',
          'أوقات التوصيل هي تقديرات وقد تتغير بسبب الازدحام أو الطقس أو ظروف أخرى.',
          'المستخدم مسؤول عن تقديم عنوان توصيل دقيق وصحيح داخل الشوملي والمناطق المشمولة بالتوصيل.',
        ],
      },
      {
        id: 5,
        icon: 'wallet',
        title: '٥. الأسعار والمدفوعات',
        paragraphs: [
          'تحدد أسعار المنتجات من قبل أصحاب المتاجر.',
          'قد يتم تطبيق رسوم توصيل أو خدمة إضافية.',
          'يتم عرض الإجمالي النهائي قبل تأكيد الطلب.',
        ],
      },
      {
        id: 6,
        icon: 'rotateCcw',
        title: '٦. الإلغاء والاسترداد',
        paragraphs: [
          'يمكن إلغاء الطلبات فقط وفقاً لسياسة الإلغاء الخاصة بالتطبيق.',
          'قد لا تكون الطلبات التي دخلت مرحلة التحضير مؤهلة للإلغاء.',
          'تتم عمليات الاسترداد وفقاً لسياسة الاسترداد الخاصة بالتطبيق عندما ينطبق ذلك.',
        ],
      },
      {
        id: 7,
        icon: 'handshake',
        title: '٧. مسؤوليات المستخدم',
        paragraphs: ['على المستخدم:'],
        bullets: [
          'احترام أصحاب المتاجر ومندوبي التوصيل',
          'تجنب السلوك المسيء أو غير اللائق',
          'تجنب انتهاك أي قوانين سارية أثناء استخدام التطبيق',
        ],
      },
      {
        id: 8,
        icon: 'shieldCheck',
        title: '٨. مسؤوليات التطبيق',
        paragraphs: [
          'يسعى التطبيق إلى تقديم خدمات موثوقة.',
          'يعمل التطبيق على تحسين منصته باستمرار.',
          'لا يضمن التطبيق توفر خدمة مستمرة دون انقطاع في جميع الأوقات.',
        ],
      },
      {
        id: 9,
        icon: 'ban',
        title: '٩. تعليق الحساب',
        paragraphs: [
          'يحتفظ التطبيق بالحق في تعليق أو إنهاء أي حساب بشكل دائم في حال انتهاك هذه الشروط والأحكام أو إساءة استخدام الخدمة.',
        ],
        tone: 'warning',
      },
      {
        id: 10,
        icon: 'refreshCw',
        title: '١٠. تحديثات الشروط',
        paragraphs: [
          'قد يتم تحديث هذه الشروط والأحكام من وقت لآخر. سيتم إشعارك داخل التطبيق عند إجراء تغييرات جوهرية.',
        ],
        closingNote:
          'يُعتبر الاستمرار في استخدام التطبيق بعد التحديثات موافقة منك على الشروط المعدّلة.',
      },
    ],
    copyright: '© 2026 شوملي مول - Shomali Mall. جميع الحقوق محفوظة.',
  },
  en: {
    lang: 'en',
    dir: 'ltr',
    pageTitle: 'Terms & Conditions',
    backLabel: 'Back',
    languageSwitchAriaLabel: 'Switch language to Arabic',
    heroTitle: 'Shomali Mall Terms of Use',
    heroSubtitle: 'By using the app, you agree to the following rules and responsibilities.',
    lastUpdatedPrefix: 'Last Updated:',
    lastUpdatedLabel: `Last Updated: ${TERMS_LAST_UPDATED}`,
    sections: [
      {
        id: 1,
        icon: 'info',
        title: '1. Introduction',
        paragraphs: [
          'Welcome to Shomali Mall.',
          'By using the Shomali Mall application, you agree to these Terms and Conditions.',
          'Please read these terms carefully before using the application or creating an account.',
        ],
      },
      {
        id: 2,
        icon: 'userPlus',
        title: '2. Account Registration',
        paragraphs: [
          'Users must provide accurate and complete information when creating an account.',
          'Users are responsible for maintaining the confidentiality of their account and password.',
          'Users are responsible for all activities conducted through their account.',
        ],
      },
      {
        id: 3,
        icon: 'smartphone',
        title: '3. Use of the Application',
        paragraphs: ['The user agrees to:'],
        bullets: [
          'Use the application for lawful purposes only',
          'Not misuse the application or attempt to breach its security',
          'Not create fake accounts',
          'Not provide false or misleading information',
        ],
      },
      {
        id: 4,
        icon: 'truck',
        title: '4. Orders & Delivery',
        paragraphs: [
          'Orders are subject to product availability.',
          'Delivery times are estimates and may vary due to traffic, weather, or other circumstances.',
          'Users are responsible for providing an accurate and valid delivery address within Al-Shomali and covered delivery areas.',
        ],
      },
      {
        id: 5,
        icon: 'wallet',
        title: '5. Pricing & Payments',
        paragraphs: [
          'Product prices are set by store owners.',
          'Additional delivery or service fees may apply.',
          'The final total is displayed prior to order confirmation.',
        ],
      },
      {
        id: 6,
        icon: 'rotateCcw',
        title: '6. Cancellation & Refunds',
        paragraphs: [
          'Orders may only be cancelled in accordance with the application cancellation policy.',
          'Orders that have entered the preparation stage may not be eligible for cancellation.',
          'Refunds are processed in accordance with the application refund policy where applicable.',
        ],
      },
      {
        id: 7,
        icon: 'handshake',
        title: '7. User Responsibilities',
        paragraphs: ['The user must:'],
        bullets: [
          'Respect store owners and delivery couriers',
          'Avoid abusive or inappropriate behavior',
          'Avoid violating any applicable laws while using the application',
        ],
      },
      {
        id: 8,
        icon: 'shieldCheck',
        title: '8. Application Responsibilities',
        paragraphs: [
          'The application strives to provide reliable services.',
          'The application continuously works to improve its platform.',
          'The application does not guarantee uninterrupted service availability at all times.',
        ],
      },
      {
        id: 9,
        icon: 'ban',
        title: '9. Account Suspension',
        paragraphs: [
          'The application reserves the right to permanently suspend or terminate any account in the event of violating these Terms and Conditions or misusing the service.',
        ],
        tone: 'warning',
      },
      {
        id: 10,
        icon: 'refreshCw',
        title: '10. Updates to These Terms',
        paragraphs: [
          'These Terms and Conditions may be updated from time to time. You will be notified inside the app when material changes are made.',
        ],
        closingNote:
          'Continued use of the application after updates constitutes your acceptance of the revised terms.',
      },
    ],
    copyright: '© 2026 Shomali Mall. All rights reserved.',
  },
};
