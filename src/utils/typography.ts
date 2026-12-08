export interface FluidTypeToken {
  name: string;
  minRem: number;
  baseRem: number;
  vwSlope: number;
  maxRem: number;
  lineHeight: number;
}

export const SHOMALI_TYPE_SCALE: Record<string, FluidTypeToken> = {
  pageTitle: {
    name: 'shomali-page-title',
    minRem: 1.125,
    baseRem: 0.98,
    vwSlope: 0.6,
    maxRem: 1.5625,
    lineHeight: 1.35,
  },
  sectionTitle: {
    name: 'shomali-section-title',
    minRem: 1.0,
    baseRem: 0.92,
    vwSlope: 0.35,
    maxRem: 1.25,
    lineHeight: 1.38,
  },
  kpi: {
    name: 'shomali-kpi',
    minRem: 1.125,
    baseRem: 1.02,
    vwSlope: 0.45,
    maxRem: 1.4375,
    lineHeight: 1.25,
  },
  price: {
    name: 'shomali-price',
    minRem: 0.90625,
    baseRem: 0.85,
    vwSlope: 0.25,
    maxRem: 1.125,
    lineHeight: 1.3,
  },
  cardTitle: {
    name: 'shomali-card-title',
    minRem: 0.84375,
    baseRem: 0.8,
    vwSlope: 0.2,
    maxRem: 0.98,
    lineHeight: 1.45,
  },
  body: {
    name: 'shomali-body',
    minRem: 0.8125,
    baseRem: 0.785,
    vwSlope: 0.14,
    maxRem: 0.9375,
    lineHeight: 1.65,
  },
  btn: {
    name: 'shomali-btn',
    minRem: 0.765,
    baseRem: 0.74,
    vwSlope: 0.14,
    maxRem: 0.875,
    lineHeight: 1.25,
  },
  tab: {
    name: 'shomali-tab',
    minRem: 0.735,
    baseRem: 0.71,
    vwSlope: 0.14,
    maxRem: 0.875,
    lineHeight: 1.25,
  },
  subtext: {
    name: 'shomali-subtext',
    minRem: 0.75,
    baseRem: 0.725,
    vwSlope: 0.11,
    maxRem: 0.825,
    lineHeight: 1.55,
  },
  badge: {
    name: 'shomali-badge',
    minRem: 0.75,
    baseRem: 0.73,
    vwSlope: 0.08,
    maxRem: 0.8,
    lineHeight: 1.3,
  },
};

export function evaluateFluidPx(
  token: FluidTypeToken,
  viewportWidthPx: number,
  rootFontPx = 16
): number {
  const minPx = token.minRem * rootFontPx;
  const maxPx = token.maxRem * rootFontPx;
  const preferredPx = token.baseRem * rootFontPx + (token.vwSlope / 100) * viewportWidthPx;
  return Math.max(minPx, Math.min(maxPx, preferredPx));
}
