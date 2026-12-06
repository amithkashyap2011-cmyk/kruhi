import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { designTokens } from '../theme/tokens';
import {
  GOLDEN_LAYOUT,
  GOLDEN_RADII,
  GOLDEN_SPACING,
  GOLDEN_TYPE_SCALE,
} from '../theme/goldenRatio';
import {
  COMMODITY_CATEGORIES,
  CommodityCategoryFilter,
} from '../utils/commodityCategories';

const C = designTokens.colors;

export type CategoryFilterBarProps = {
  selectedCategory: CommodityCategoryFilter;
  onSelectCategory: (category: CommodityCategoryFilter) => void;
  counts?: Partial<Record<CommodityCategoryFilter, number>>;
  label?: string;
};

export function CategoryFilterBar({
  selectedCategory,
  onSelectCategory,
  counts,
  label = 'CATEGORY',
}: CategoryFilterBarProps) {
  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.labelGroup}>
          <Feather name="layers" size={13} color={C.green} />
          <Text style={styles.label}>{label}</Text>
        </View>
        {selectedCategory !== 'all' ? (
          <Pressable
            onPress={() => onSelectCategory('all')}
            accessibilityRole="button"
            accessibilityLabel="Show all categories"
            hitSlop={8}
          >
            <Text style={styles.resetText}>Show all</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {COMMODITY_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.key;
          const count = counts?.[cat.key];
          return (
            <Pressable
              key={cat.key}
              onPress={() => onSelectCategory(cat.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Filter by ${cat.label}`}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Feather
                name={cat.icon}
                size={14}
                color={active ? C.accentText : C.green}
              />
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {cat.shortLabel}
              </Text>
              {typeof count === 'number' ? (
                <View style={[styles.badge, active && styles.badgeActive]}>
                  <Text
                    style={[styles.badgeText, active && styles.badgeTextActive]}
                  >
                    {count}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: GOLDEN_SPACING.xs,
  },
  labelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xxs + 2,
  },
  label: {
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  resetText: {
    color: C.green,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  row: {
    flexDirection: 'row',
    gap: GOLDEN_SPACING.xs,
    paddingVertical: 2,
  },
  pill: {
    minHeight: GOLDEN_LAYOUT.minTouchHeight - 6, // 42px crisp tactile pill
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xxs + 2,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs,
    borderRadius: GOLDEN_RADII.sm,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
  },
  pillActive: {
    backgroundColor: C.accent,
    borderColor: C.accentStrong,
  },
  pillText: {
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  pillTextActive: {
    color: C.accentText,
    fontWeight: '900',
  },
  badge: {
    backgroundColor: C.surface,
    borderRadius: GOLDEN_RADII.pill,
    paddingHorizontal: GOLDEN_SPACING.xxs + 3,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: C.border,
  },
  badgeActive: {
    backgroundColor: C.forestDeep,
    borderColor: C.forestDeep,
  },
  badgeText: {
    color: C.mutedStrong,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '800',
  },
  badgeTextActive: {
    color: C.white,
  },
});
