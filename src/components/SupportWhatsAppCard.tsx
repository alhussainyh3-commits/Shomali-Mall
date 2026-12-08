import { Headphones, MessageCircle } from 'lucide-react';
import {
  buildWhatsAppSupportUrl,
  getSupportWhatsAppLineForAudience,
  type SupportAudience,
} from '../utils/supportContact';

interface SupportWhatsAppCardProps {
  audience: SupportAudience;
  settings?: { supportPhone1?: string; supportPhone2?: string } | null;
}

export function SupportWhatsAppCard({ audience, settings }: SupportWhatsAppCardProps) {
  const line = getSupportWhatsAppLineForAudience(audience, settings);
  const subtitle =
    audience === 'partner'
      ? 'للمساعدة الفورية الخاصة بالتجار والمندوبين ومتابعة الطلبات والحسابات عبر واتساب.'
      : 'للاستفسارات أو المساعدة في طلباتك، تواصل مباشرة مع فريق خدمة دعم الزبائن عبر واتساب.';

  return (
    <div
      data-testid="whatsapp-support-card"
      data-support-audience={audience}
      className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <Headphones className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
            {line.roleLabel}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {subtitle}
          </p>
        </div>
      </div>

      <a
        href={buildWhatsAppSupportUrl(line.internationalPhone)}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`whatsapp-support-link-${line.id}`}
        aria-label={`التواصل مع ${line.roleLabel} عبر واتساب`}
        className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50/75 hover:bg-emerald-100/80 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/55 border border-emerald-200 dark:border-emerald-800/80 transition-colors cursor-pointer group"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 text-right">
            <span className="block text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
              {line.roleLabel}
            </span>
            <span className="block text-xs font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
              تواصل مباشر عبر واتساب
            </span>
          </div>
        </div>
        <span className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold shrink-0 whitespace-nowrap">
          مراسلة واتساب
        </span>
      </a>
    </div>
  );
}

interface SupportWhatsAppFooterLinksProps {
  audience: SupportAudience;
  settings?: { supportPhone1?: string; supportPhone2?: string } | null;
}

export function SupportWhatsAppFooterLinks({
  audience,
  settings,
}: SupportWhatsAppFooterLinksProps) {
  const line = getSupportWhatsAppLineForAudience(audience, settings);

  return (
    <div
      data-testid="footer-whatsapp-support"
      data-support-audience={audience}
      className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] sm:text-[11px]"
    >
      <a
        href={buildWhatsAppSupportUrl(line.internationalPhone)}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`footer-whatsapp-${line.id}`}
        aria-label={`مراسلة ${line.roleLabel} عبر واتساب`}
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800 font-bold text-[10px] sm:text-[11px] transition-colors whitespace-nowrap"
      >
        <MessageCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>{line.roleLabel}</span>
      </a>
    </div>
  );
}
