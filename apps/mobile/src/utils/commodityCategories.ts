/**
 * KRUSHIK AI — Commodity Category Classification
 * Supports: Cash Crop, Food Crop, Animal Husbandry.
 * Uses explicit API category when available, otherwise classifies by commodity name.
 */

export type CommodityCategoryKey =
  | 'cash_crop'
  | 'food_crop'
  | 'animal_husbandry';

export type CommodityCategoryFilter = 'all' | CommodityCategoryKey;

export type CommodityCategoryMeta = {
  key: CommodityCategoryFilter;
  label: string;
  shortLabel: string;
  description: string;
  icon: 'grid' | 'trending-up' | 'sun' | 'heart';
};

export const COMMODITY_CATEGORIES: readonly CommodityCategoryMeta[] = [
  {
    key: 'all',
    label: 'All Categories',
    shortLabel: 'All',
    description: 'All verified crops & livestock',
    icon: 'grid',
  },
  {
    key: 'cash_crop',
    label: 'Cash Crop',
    shortLabel: 'Cash Crop',
    description: 'Arecanut, coffee, pepper, cotton, spices',
    icon: 'trending-up',
  },
  {
    key: 'food_crop',
    label: 'Food Crop',
    shortLabel: 'Food Crop',
    description: 'Paddy, ragi, maize, pulses, vegetables',
    icon: 'sun',
  },
  {
    key: 'animal_husbandry',
    label: 'Animal Husbandry',
    shortLabel: 'Animal Husbandry',
    description: 'Dairy, milk, poultry, eggs, livestock, honey',
    icon: 'heart',
  },
] as const;

const ANIMAL_HUSBANDRY_KEYWORDS = [
  'milk',
  'dairy',
  'curd',
  'ghee',
  'butter',
  'paneer',
  'cattle',
  'cow',
  'buffalo',
  'ox',
  'bull',
  'calf',
  'goat',
  'sheep',
  'lamb',
  'mutton',
  'poultry',
  'chicken',
  'broiler',
  'hen',
  'egg',
  'duck',
  'fish',
  'fisheries',
  'prawn',
  'shrimp',
  'aquaculture',
  'honey',
  'apiculture',
  'wool',
  'pork',
  'pig',
  'livestock',
  'animal',
  'fodder',
  'silkworm',
  'cocoon',
];

const CASH_CROP_KEYWORDS = [
  'arecanut',
  'areca',
  'betelnut',
  'betel',
  'supari',
  'coffee',
  'tea',
  'rubber',
  'cotton',
  'sugarcane',
  'jaggery',
  'gur',
  'tobacco',
  'jute',
  'pepper',
  'black pepper',
  'cardamom',
  'clove',
  'nutmeg',
  'cinnamon',
  'vanilla',
  'cocoa',
  'cashew',
  'coconut',
  'copra',
  'ginger',
  'turmeric',
  'chilli',
  'chilly',
  'chillies',
  'dry chilli',
  'coriander',
  'cumin',
  'jeera',
  'fennel',
  'fenugreek',
  'mustard',
  'groundnut',
  'peanut',
  'sunflower',
  'soyabean',
  'soybean',
  'sesame',
  'til',
  'castor',
  'linseed',
  'safflower',
  'oilseed',
  'oil seed',
  'silk',
  'mulberry',
  'spice',
];

const FOOD_CROP_KEYWORDS = [
  'paddy',
  'rice',
  'wheat',
  'maize',
  'corn',
  'ragi',
  'finger millet',
  'jowar',
  'sorghum',
  'bajra',
  'pearl millet',
  'millet',
  'barley',
  'oats',
  'pulse',
  'tur',
  'arhar',
  'toor',
  'moong',
  'green gram',
  'urad',
  'black gram',
  'chana',
  'bengal gram',
  'gram',
  'lentil',
  'masoor',
  'rajma',
  'pea',
  'onion',
  'potato',
  'tomato',
  'brinjal',
  'cabbage',
  'cauliflower',
  'carrot',
  'beans',
  'okra',
  'bhindi',
  'cucumber',
  'pumpkin',
  'gourd',
  'spinach',
  'garlic',
  'banana',
  'mango',
  'apple',
  'grape',
  'orange',
  'papaya',
  'pomegranate',
  'guava',
  'watermelon',
  'pineapple',
  'sapota',
  'vegetable',
  'fruit',
  'grain',
  'cereal',
];

export function normalizeExplicitCategory(
  raw?: string | null,
): CommodityCategoryKey | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (
    val === 'cash_crop' ||
    val === 'cash_crops' ||
    val === 'cash' ||
    val === 'commercial' ||
    val === 'plantation' ||
    val === 'spices'
  ) {
    return 'cash_crop';
  }
  if (
    val === 'food_crop' ||
    val === 'food_crops' ||
    val === 'food' ||
    val === 'cereal' ||
    val === 'cereals' ||
    val === 'grains' ||
    val === 'pulses' ||
    val === 'vegetables' ||
    val === 'fruits'
  ) {
    return 'food_crop';
  }
  if (
    val === 'animal_husbandry' ||
    val === 'livestock' ||
    val === 'dairy' ||
    val === 'poultry' ||
    val === 'fisheries' ||
    val === 'animal'
  ) {
    return 'animal_husbandry';
  }
  return null;
}

export function classifyCommodityCategory(
  commodity?: string | null,
  explicitCategory?: string | null,
): CommodityCategoryKey {
  const fromExplicit = normalizeExplicitCategory(explicitCategory);
  if (fromExplicit) return fromExplicit;

  const text = (commodity || '').trim().toLowerCase();
  if (!text) return 'food_crop';

  if (ANIMAL_HUSBANDRY_KEYWORDS.some((kw) => text.includes(kw))) {
    return 'animal_husbandry';
  }
  if (CASH_CROP_KEYWORDS.some((kw) => text.includes(kw))) {
    return 'cash_crop';
  }
  if (FOOD_CROP_KEYWORDS.some((kw) => text.includes(kw))) {
    return 'food_crop';
  }

  return 'food_crop';
}

export function getCategoryMeta(
  key: CommodityCategoryFilter,
): CommodityCategoryMeta {
  return (
    COMMODITY_CATEGORIES.find((c) => c.key === key) ?? COMMODITY_CATEGORIES[0]
  );
}
