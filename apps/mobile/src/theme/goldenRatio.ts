/**
 * KRUSHIK AI — Golden Ratio (φ = 1.618) design foundation
 * Central reference for proportions, Fibonacci spacing, radii, and typographic hierarchy.
 * Use proportionally where it improves clarity and scannability; accessibility takes priority.
 */

export const GOLDEN_RATIO = 1.618;
export const GOLDEN_INVERSE = 1 / GOLDEN_RATIO; // ≈ 0.618

/** Fibonacci / Golden-Ratio spacing scale (px) */
export const GOLDEN_SPACING = {
  xxs: 4,
  xs: 8,
  sm: 13,
  md: 21,
  lg: 34,
  xl: 55,
  xxl: 89,
} as const;

/** Golden-Ratio harmonic type scale (px) — accessible floor of 11px */
export const GOLDEN_TYPE_SCALE = {
  micro: 11,
  caption: 12,
  body: 14,
  bodyLarge: 16,
  section: 21,
  heading: 26,
  display: 34,
  displayLarge: 42,
} as const;

/** Harmonic line heights derived from φ (~1.4–1.618x font size) */
export const GOLDEN_LINE_HEIGHT = {
  micro: 15,
  caption: 18,
  body: 22,
  bodyLarge: 25,
  section: 28,
  heading: 34,
  display: 42,
  displayLarge: 52,
} as const;

/** Fibonacci border radii */
export const GOLDEN_RADII = {
  xs: 8,
  sm: 13,
  md: 21,
  lg: 34,
  pill: 999,
} as const;

/** Golden-Ratio split & accessible control dimensions */
export const GOLDEN_LAYOUT = {
  primary: GOLDEN_RATIO / (1 + GOLDEN_RATIO), // 0.618
  secondary: 1 / (1 + GOLDEN_RATIO), // 0.382
  primaryFlex: GOLDEN_RATIO, // 1.618
  secondaryFlex: 1,
  contentMaxWidth: 520,
  mobileGutter: 13,
  cardRadius: 21,
  sectionGap: 21,
  minTouchHeight: 48,
  controlHeight: 48,
} as const;
