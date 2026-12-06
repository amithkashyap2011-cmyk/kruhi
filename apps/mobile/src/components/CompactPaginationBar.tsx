import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { designTokens } from '../theme/tokens';
import {
  GOLDEN_RADII,
  GOLDEN_SPACING,
  GOLDEN_TYPE_SCALE,
} from '../theme/goldenRatio';

const C = designTokens.colors;

export type CompactPaginationBarProps = {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
};

export function CompactPaginationBar({
  page,
  pageSize,
  totalItems,
  onPageChange,
  itemLabel = 'items',
}: CompactPaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  return (
    <View style={styles.container}>
      <Text style={styles.rangeText} numberOfLines={1}>
        {start}–{end} of {totalItems} {itemLabel}
      </Text>
      <View style={styles.controls}>
        <Pressable
          onPress={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage <= 1}
          accessibilityRole="button"
          accessibilityLabel="Previous page"
          style={[styles.navBtn, safePage <= 1 && styles.navBtnDisabled]}
        >
          <Feather
            name="chevron-left"
            size={15}
            color={safePage <= 1 ? C.muted : C.forestDeep}
          />
          <Text
            style={[
              styles.navBtnText,
              safePage <= 1 && styles.navBtnTextDisabled,
            ]}
          >
            Prev
          </Text>
        </Pressable>

        <View style={styles.pageBadge}>
          <Text style={styles.pageBadgeText}>
            {safePage}/{totalPages}
          </Text>
        </View>

        <Pressable
          onPress={() => onPageChange(Math.min(totalPages, safePage + 1))}
          disabled={safePage >= totalPages}
          accessibilityRole="button"
          accessibilityLabel="Next page"
          style={[
            styles.navBtn,
            safePage >= totalPages && styles.navBtnDisabled,
          ]}
        >
          <Text
            style={[
              styles.navBtnText,
              safePage >= totalPages && styles.navBtnTextDisabled,
            ]}
          >
            Next
          </Text>
          <Feather
            name="chevron-right"
            size={15}
            color={safePage >= totalPages ? C.muted : C.forestDeep}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: GOLDEN_SPACING.xs,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs,
    backgroundColor: C.background,
    borderRadius: GOLDEN_RADII.sm,
    borderWidth: 1,
    borderColor: C.border,
    marginTop: GOLDEN_SPACING.xs,
  },
  rangeText: {
    flex: 1,
    minWidth: 0,
    color: C.mutedStrong,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '700',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xxs + 2,
  },
  navBtn: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: GOLDEN_SPACING.xs + 2,
    borderRadius: GOLDEN_RADII.xs,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  navBtnDisabled: {
    opacity: 0.45,
  },
  navBtnText: {
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  navBtnTextDisabled: {
    color: C.muted,
  },
  pageBadge: {
    minWidth: 42,
    minHeight: 36,
    paddingHorizontal: GOLDEN_SPACING.xs,
    borderRadius: GOLDEN_RADII.xs,
    backgroundColor: C.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBadgeText: {
    color: C.accentText,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '900',
  },
});
