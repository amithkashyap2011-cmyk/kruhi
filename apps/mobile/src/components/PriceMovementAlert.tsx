import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { designTokens } from '../theme/tokens';
import {
  GOLDEN_LAYOUT,
  GOLDEN_SPACING,
  GOLDEN_TYPE_SCALE,
} from '../theme/goldenRatio';
import { PriceTrendInfo } from './PriceTrendBadge';

const C = designTokens.colors;

export type MovementComparableRecord = {
  id: string;
  commodity: string;
  market: string;
  variety: string | null;
  priceDate: string;
  modalPrice: number | null;
};

export type MovementSignal = {
  record: MovementComparableRecord;
  trend: PriceTrendInfo;
  severity: 'strong' | 'moderate';
  score: number;
};

export type MarketMovementSummary = {
  topPositive: MovementSignal | null;
  topNegative: MovementSignal | null;
  positiveList: MovementSignal[];
  negativeList: MovementSignal[];
  flatCount: number;
};

/**
 * Market Movement Detection Algorithm
 * Ranks verified commodity-mandi pairs by momentum score:
 *   score = |percentChange| * 1.618 + min(|delta| / 500, 10)
 * Thresholds:
 *   - strong: |percentChange| >= 2.0% OR |delta| >= ₹500
 *   - moderate: any non-zero change below strong threshold
 */
export function analyzeMarketMovements(
  records: MovementComparableRecord[],
  trendMap: Record<string, PriceTrendInfo>,
): MarketMovementSummary {
  const positiveList: MovementSignal[] = [];
  const negativeList: MovementSignal[] = [];
  let flatCount = 0;

  for (const record of records) {
    const trend = trendMap[record.id];
    if (!trend) continue;

    if (trend.direction === 'flat') {
      flatCount += 1;
      continue;
    }

    const absPct = Math.abs(trend.percentChange);
    const absDelta = Math.abs(trend.delta);
    const severity: 'strong' | 'moderate' =
      absPct >= 2 || absDelta >= 500 ? 'strong' : 'moderate';
    const score = absPct * 1.618 + Math.min(absDelta / 500, 10);

    const signal: MovementSignal = {
      record,
      trend,
      severity,
      score,
    };

    if (trend.direction === 'up') {
      positiveList.push(signal);
    } else if (trend.direction === 'down') {
      negativeList.push(signal);
    }
  }

  positiveList.sort((a, b) => b.score - a.score);
  negativeList.sort((a, b) => b.score - a.score);

  return {
    topPositive: positiveList[0] ?? null,
    topNegative: negativeList[0] ?? null,
    positiveList,
    negativeList,
    flatCount,
  };
}

function formatInr(value: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `₹${new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.abs(value))}`;
}

type Props = {
  records: MovementComparableRecord[];
  trendMap: Record<string, PriceTrendInfo>;
  onOpenTrends: () => void;
  onOpenMandis: () => void;
};

export function PriceMovementAlert({
  records,
  trendMap,
  onOpenTrends,
  onOpenMandis,
}: Props) {
  const [activeFilter, setActiveFilter] = useState<'all' | 'up' | 'down'>('all');
  const [dismissed, setDismissed] = useState(false);

  const summary = useMemo(
    () => analyzeMarketMovements(records, trendMap),
    [records, trendMap],
  );

  if (dismissed) return null;

  const hasLiveSignals =
    summary.positiveList.length > 0 || summary.negativeList.length > 0;

  if (!hasLiveSignals) {
    return null;
  }

  const showPositive = activeFilter === 'all' || activeFilter === 'up';
  const showNegative = activeFilter === 'all' || activeFilter === 'down';

  return (
    <View style={styles.container}>
      {/* Golden-ratio header: 61.8% title/copy, 38.2% breadth pills + dismiss */}
      <View style={styles.headerRow}>
        <View style={styles.headerPrimary}>
          <Text style={styles.eyebrow}>PRICE MOVEMENT ALERTS</Text>
          <Text style={styles.title}>Market Pulse Signals</Text>
        </View>
        <View style={styles.headerSecondary}>
          <View style={styles.breadthRow}>
            <View style={[styles.breadthPill, styles.breadthUp]}>
              <Text style={styles.breadthUpText}>
                ▲ {summary.positiveList.length}
              </Text>
            </View>
            <View style={[styles.breadthPill, styles.breadthDown]}>
              <Text style={styles.breadthDownText}>
                ▼ {summary.negativeList.length}
              </Text>
            </View>
            <Pressable
              onPress={() => setDismissed(true)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss movement alerts"
              style={styles.dismissBtn}
            >
              <Feather name="x" size={14} color={C.muted} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Filter pills */}
      <View style={styles.filterRow}>
        {(
          [
            { key: 'all', label: 'All Movements' },
            { key: 'up', label: `+ve Gainers (${summary.positiveList.length})` },
            { key: 'down', label: `-ve Drops (${summary.negativeList.length})` },
          ] as const
        ).map((tab) => {
          const active = activeFilter === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveFilter(tab.key)}
              accessibilityRole="button"
              style={[styles.filterPill, active && styles.filterPillActive]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  active && styles.filterPillTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* +ve Movement Card (61.8% info / 38.2% metric) */}
      {showPositive && summary.topPositive ? (
        <Pressable
          onPress={onOpenTrends}
          accessibilityRole="button"
          style={[styles.signalCard, styles.signalCardUp]}
        >
          <View style={styles.signalPrimary}>
            <View style={styles.signalTagRow}>
              <Feather name="trending-up" size={13} color="#157347" />
              <Text style={styles.signalTagUp}>
                +VE MOVEMENT ·{' '}
                {summary.topPositive.severity === 'strong'
                  ? 'SURGE ALERT'
                  : 'GAINING'}
              </Text>
            </View>
            <Text style={styles.signalHeadline} numberOfLines={1}>
              {summary.topPositive.record.commodity}
              {summary.topPositive.record.variety
                ? ` · ${summary.topPositive.record.variety}`
                : ''}
            </Text>
            <Text style={styles.signalSub} numberOfLines={1}>
              {summary.topPositive.record.market} · Up vs{' '}
              {summary.topPositive.trend.previousDate}
            </Text>
          </View>
          <View style={styles.signalSecondary}>
            <Text style={styles.signalDeltaUp}>
              +{formatInr(summary.topPositive.trend.delta)}
            </Text>
            <Text style={styles.signalPctUp}>
              ▲ +{Math.abs(summary.topPositive.trend.percentChange).toFixed(1)}%
            </Text>
          </View>
        </Pressable>
      ) : null}

      {/* -ve Movement Card (61.8% info / 38.2% metric) */}
      {showNegative && summary.topNegative ? (
        <Pressable
          onPress={onOpenMandis}
          accessibilityRole="button"
          style={[styles.signalCard, styles.signalCardDown]}
        >
          <View style={styles.signalPrimary}>
            <View style={styles.signalTagRow}>
              <Feather name="trending-down" size={13} color="#C62828" />
              <Text style={styles.signalTagDown}>
                -VE MOVEMENT ·{' '}
                {summary.topNegative.severity === 'strong'
                  ? 'DROP ALERT'
                  : 'EASING'}
              </Text>
            </View>
            <Text style={styles.signalHeadline} numberOfLines={1}>
              {summary.topNegative.record.commodity}
              {summary.topNegative.record.variety
                ? ` · ${summary.topNegative.record.variety}`
                : ''}
            </Text>
            <Text style={styles.signalSub} numberOfLines={1}>
              {summary.topNegative.record.market} · Down vs{' '}
              {summary.topNegative.trend.previousDate}
            </Text>
          </View>
          <View style={styles.signalSecondary}>
            <Text style={styles.signalDeltaDown}>
              -{formatInr(summary.topNegative.trend.delta)}
            </Text>
            <Text style={styles.signalPctDown}>
              ▼ -{Math.abs(summary.topNegative.trend.percentChange).toFixed(1)}%
            </Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: C.surface,
    borderRadius: GOLDEN_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: C.border,
    padding: GOLDEN_SPACING.sm,
    marginBottom: GOLDEN_SPACING.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: GOLDEN_SPACING.xs,
  },
  headerPrimary: {
    flex: GOLDEN_LAYOUT.primary,
    paddingRight: GOLDEN_SPACING.xs,
  },
  headerSecondary: {
    flex: GOLDEN_LAYOUT.secondary,
    alignItems: 'flex-end',
  },
  eyebrow: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.bodyLarge,
    fontWeight: '900',
    marginTop: 2,
  },
  breadthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  breadthPill: {
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  breadthUp: {
    backgroundColor: '#E6F4EA',
  },
  breadthDown: {
    backgroundColor: '#FDECEC',
  },
  breadthUpText: {
    color: '#157347',
    fontSize: 10,
    fontWeight: '900',
  },
  breadthDownText: {
    color: '#C62828',
    fontSize: 10,
    fontWeight: '900',
  },
  dismissBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: C.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: GOLDEN_SPACING.xs,
  },
  filterPill: {
    backgroundColor: C.background,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 13,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  filterPillActive: {
    backgroundColor: C.forestDeep,
    borderColor: C.forestDeep,
  },
  filterPillText: {
    color: C.mutedStrong,
    fontSize: 10,
    fontWeight: '800',
  },
  filterPillTextActive: {
    color: C.white,
  },
  signalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: GOLDEN_SPACING.sm,
    borderWidth: 1,
    padding: GOLDEN_SPACING.sm,
    marginTop: GOLDEN_SPACING.xs,
  },
  signalCardUp: {
    backgroundColor: '#F2FAF4',
    borderColor: '#B7DFC2',
  },
  signalCardDown: {
    backgroundColor: '#FFF5F5',
    borderColor: '#F5C2C0',
  },
  signalPrimary: {
    flex: GOLDEN_LAYOUT.primary,
    paddingRight: GOLDEN_SPACING.xs,
  },
  signalSecondary: {
    flex: GOLDEN_LAYOUT.secondary,
    alignItems: 'flex-end',
  },
  signalTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  signalTagUp: {
    color: '#157347',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  signalTagDown: {
    color: '#C62828',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  signalHeadline: {
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.body,
    fontWeight: '900',
    marginTop: 3,
  },
  signalSub: {
    color: C.mutedStrong,
    fontSize: 10,
    marginTop: 2,
  },
  signalDeltaUp: {
    color: '#157347',
    fontSize: GOLDEN_TYPE_SCALE.bodyLarge,
    fontWeight: '900',
  },
  signalPctUp: {
    color: '#157347',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 2,
  },
  signalDeltaDown: {
    color: '#C62828',
    fontSize: GOLDEN_TYPE_SCALE.bodyLarge,
    fontWeight: '900',
  },
  signalPctDown: {
    color: '#C62828',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 2,
  },
});
