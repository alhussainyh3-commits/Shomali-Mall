import {
  Apple,
  BookOpen,
  CakeSlice,
  Croissant,
  Home,
  LayoutGrid,
  MonitorSmartphone,
  Pill,
  Shirt,
  ShoppingCart,
  Sparkles,
  Utensils,
} from 'lucide-react';
import type { CategoryId } from '../types/marketplace';

interface CategoryIconProps {
  categoryId: CategoryId | string;
  label?: string;
  isSelected?: boolean;
  className?: string;
}

const CATEGORY_ICON_COLOR_MAP: Record<string, string> = {
  all: 'text-[#0052CC] dark:text-blue-400',
  restaurants: 'text-orange-500 dark:text-orange-400',
  homemade: 'text-amber-500 dark:text-amber-400',
  supermarket: 'text-sky-500 dark:text-sky-400',
  pharmacy: 'text-emerald-600 dark:text-emerald-400',
  produce: 'text-green-600 dark:text-green-400',
  library: 'text-indigo-500 dark:text-indigo-400',
  bakery: 'text-amber-600 dark:text-yellow-400',
  sweets: 'text-pink-500 dark:text-pink-400',
  cosmetics: 'text-purple-600 dark:text-fuchsia-400',
  clothing: 'text-teal-600 dark:text-teal-400',
  mobiles: 'text-[#0052CC] dark:text-blue-400',
};

function resolveCategoryThemeKey(categoryId: CategoryId | string, label?: string): string {
  const cleanLabel = (label ?? '').trim();
  if (categoryId === 'library' || cleanLabel.includes('مكتبة')) {
    return 'library';
  }
  if (
    categoryId === 'bakery' ||
    cleanLabel.includes('مخبز') ||
    cleanLabel.includes('معجنات')
  ) {
    return 'bakery';
  }
  return categoryId in CATEGORY_ICON_COLOR_MAP ? categoryId : 'all';
}

export function getCategoryButtonColorClasses(
  _categoryId: CategoryId | string,
  isSelected: boolean,
  _label?: string
): string {
  if (isSelected) {
    return 'bg-[#0052CC] text-white border-[#0052CC] shadow-xs';
  }
  return 'bg-white text-[#0052CC] border-slate-200/90 hover:bg-blue-50/75 hover:border-[#0052CC]/30 dark:bg-slate-800/90 dark:text-[#60A5FA] dark:border-slate-700/80 dark:hover:bg-slate-700/80 dark:hover:border-blue-500/40';
}

export function CategoryIcon({
  categoryId,
  label,
  isSelected = false,
  className = 'w-4 h-4 shrink-0',
}: CategoryIconProps) {
  const key = resolveCategoryThemeKey(categoryId, label);
  const iconColorClass = isSelected
    ? 'text-white'
    : CATEGORY_ICON_COLOR_MAP[key] ?? CATEGORY_ICON_COLOR_MAP.all;
  const combinedClass = `${className} ${iconColorClass}`;

  switch (key) {
    case 'all':
      return <LayoutGrid className={combinedClass} aria-hidden="true" />;
    case 'restaurants':
      return <Utensils className={combinedClass} aria-hidden="true" />;
    case 'homemade':
      return <Home className={combinedClass} aria-hidden="true" />;
    case 'supermarket':
      return <ShoppingCart className={combinedClass} aria-hidden="true" />;
    case 'pharmacy':
      return <Pill className={combinedClass} aria-hidden="true" />;
    case 'produce':
      return <Apple className={combinedClass} aria-hidden="true" />;
    case 'library':
      return <BookOpen className={combinedClass} aria-hidden="true" />;
    case 'bakery':
      return <Croissant className={combinedClass} aria-hidden="true" />;
    case 'sweets':
      return <CakeSlice className={combinedClass} aria-hidden="true" />;
    case 'cosmetics':
      return <Sparkles className={combinedClass} aria-hidden="true" />;
    case 'clothing':
      return <Shirt className={combinedClass} aria-hidden="true" />;
    case 'mobiles':
      return <MonitorSmartphone className={combinedClass} aria-hidden="true" />;
    default:
      return <LayoutGrid className={combinedClass} aria-hidden="true" />;
  }
}
