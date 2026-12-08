import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  Cookie,
  Database,
  Info,
  Lock,
  MapPin,
  Settings,
  Share2,
  Shield,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  PRIVACY_POLICY_CONTENT,
  PRIVACY_POLICY_LAST_UPDATED,
  type PrivacyPolicyLanguage,
  type PrivacySectionIconKey,
} from '../utils/privacyPolicy';
import type { ThemeMode } from '../utils/theme';

interface PrivacyPolicyPageProps {
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onBack: () => void;
}

const SECTION_ICONS: Record<PrivacySectionIconKey, typeof Info> = {
  info: Info,
  database: Database,
  settings: Settings,
  share: Share2,
  lock: Lock,
  mapPin: MapPin,
  cookie: Cookie,
  userCheck: UserCheck,
  bell: Bell,
  trash: Trash2,
};

export function PrivacyPolicyPage({ onBack }: PrivacyPolicyPageProps) {
  const [lang, setLang] = useState<PrivacyPolicyLanguage>('ar');
  const doc = PRIVACY_POLICY_CONTENT[lang];
  const isArabic = lang === 'ar';

  const handleToggleLanguage = () => {
    setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
  };

  return (
    <div
      dir={doc.dir}
      lang={doc.lang}
      data-testid="privacy-policy-page"
      className="min-h-full bg-[#0B1120] text-slate-100 flex flex-col"
    >
      {/* 1. Sticky Top Header */}
      <header
        data-testid="privacy-policy-header"
        className="sticky top-0 z-30 h-14 bg-[#0B1120]/92 backdrop-blur-md border-b border-white/[0.08]"
      >
        <div className="max-w-3xl mx-auto h-full px-3 sm:px-5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="justify-self-start">
            <button
              type="button"
              data-testid="privacy-back-btn"
              onClick={onBack}
              aria-label={doc.backLabel}
              className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 border border-white/[0.08] text-slate-100 flex items-center justify-center transition-all cursor-pointer"
            >
              {isArabic ? (
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              ) : (
                <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>

          <h1
            data-testid="privacy-page-title"
            className="justify-self-center text-base sm:text-lg font-extrabold text-white tracking-tight text-center whitespace-nowrap"
          >
            {doc.pageTitle}
          </h1>

          <div className="justify-self-end">
            <button
              type="button"
              data-testid="privacy-lang-toggle"
              onClick={handleToggleLanguage}
              aria-label={doc.languageSwitchAriaLabel}
              className="h-10 min-w-[78px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 border border-white/[0.1] text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className={isArabic ? 'text-[#60A5FA]' : 'text-slate-400'}>عربي</span>
              <span className="text-slate-600" aria-hidden="true">
                /
              </span>
              <span className={!isArabic ? 'text-[#60A5FA]' : 'text-slate-400'}>EN</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-5 pt-5 pb-10 space-y-4">
        {/* 2. Hero Banner Card */}
        <section
          data-testid="privacy-hero-banner"
          className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#083B9C] p-6 sm:p-7 text-white border border-blue-300/20 shadow-xl shadow-blue-950/40"
        >
          {/* Decorative Corner Shield Watermark */}
          <Shield
            aria-hidden="true"
            className={`w-36 h-36 text-white/[0.1] absolute -bottom-7 pointer-events-none ${
              isArabic ? '-left-6 -rotate-12' : '-right-6 rotate-12'
            }`}
          />

          <div className="relative z-10 flex items-start justify-between gap-4">
            <div className="space-y-2.5 flex-1 min-w-0">
              <h2
                data-testid="privacy-hero-title"
                className="text-2xl sm:text-3xl font-black tracking-tight text-white leading-tight"
              >
                {doc.heroTitle}
              </h2>
              <p
                data-testid="privacy-hero-subtitle"
                className="text-sm sm:text-base font-medium text-blue-50/95 leading-relaxed max-w-xl"
              >
                {doc.heroSubtitle}
              </p>
              <div className="pt-1.5">
                <span
                  data-testid="privacy-last-updated"
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-black/20 border border-white/20 text-xs font-bold text-white"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#F5D076] shrink-0" aria-hidden="true" />
                  <span>
                    {doc.lastUpdatedPrefix}{' '}
                    <bdi dir="ltr" className="tabular-nums">
                      {PRIVACY_POLICY_LAST_UPDATED}
                    </bdi>
                  </span>
                </span>
              </div>
            </div>

            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/15 border border-white/25 backdrop-blur-xs flex items-center justify-center shrink-0 shadow-sm">
              <Shield className="w-6 h-6 sm:w-7 sm:h-7 text-white" aria-hidden="true" />
            </div>
          </div>
        </section>

        {/* 3. Ten Legal Clause Cards */}
        <div data-testid="privacy-sections-list" className="space-y-3.5">
          {doc.sections.map((section) => {
            const Icon = SECTION_ICONS[section.icon];
            const isHighlighted = section.tone === 'danger';

            return (
              <article
                key={section.id}
                data-testid={`privacy-section-${section.id}`}
                className={`rounded-2xl p-5 sm:p-6 border transition-colors space-y-3 hover:border-[#60A5FA]/40 ${
                  isHighlighted
                    ? 'bg-[#121A2E] border-blue-500/35'
                    : 'bg-[#121A2E] border-slate-800/90'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl border bg-blue-500/10 border-blue-500/25 text-[#60A5FA] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-white leading-snug">
                    {section.title}
                  </h3>
                </div>

                {section.paragraphs && section.paragraphs.length > 0 && (
                  <div className="space-y-2">
                    {section.paragraphs.map((paragraph) => (
                      <p
                        key={paragraph}
                        className="text-sm text-slate-300 leading-7 font-medium"
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                )}

                {section.bullets && section.bullets.length > 0 && (
                  <ul className="space-y-2 pt-0.5">
                    {section.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="flex items-start gap-2.5 text-sm text-slate-200 leading-relaxed font-medium"
                      >
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full mt-2.5 shrink-0 bg-[#60A5FA]"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {section.closingNote && (
                  <p className="rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold leading-relaxed border bg-blue-500/[0.08] border-blue-500/25 text-blue-100">
                    {section.closingNote}
                  </p>
                )}
              </article>
            );
          })}
        </div>

        {/* 4. Copyright Footer */}
        <footer className="pt-4 pb-6 text-center border-t border-white/[0.07]">
          <p
            data-testid="privacy-footer-copyright"
            className="text-xs sm:text-sm font-semibold text-slate-400"
          >
            {doc.copyright}
          </p>
        </footer>
      </main>
    </div>
  );
}
