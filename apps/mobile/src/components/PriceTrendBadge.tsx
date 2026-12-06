import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

export type PriceTrendInfo = {
  direction: 'up' | 'down' | 'flat';
  delta: number;
  percentChange: number;
  previousDate: string;
};

type TrendComparableRecord = {
  id: string;
  commodity: string;
  market: string;
  variety: string | null;
  priceUnit: string | null;
  priceDate: string;
  modalPrice: number | null;
};

export function computePriceTrends(
  records: TrendComparableRecord[],
): Record<string, PriceTrendInfo> {
  const seriesMap: Record<string, TrendComparableRecord[]> = {};

  for (const record of records) {
    if (record.modalPrice == null || !Number.isFinite(record.modalPrice)) {
      continue;
    }
    const key = [
      (record.commodity || '').trim().toLowerCase(),
      (record.market || '').trim().toLowerCase(),
      (record.variety || '').trim().toLowerCase(),
      (record.priceUnit || '').trim().toLowerCase(),
    ].join('|||');

    if (!seriesMap[key]) seriesMap[key] = [];
    seriesMap[key].push(record);
  }

  const trends: Record<string, PriceTrendInfo> = {};

  for (const list of Object.values(seriesMap)) {
    const sorted = [...list].sort((a, b) =>
      a.priceDate.localeCompare(b.priceDate),
    );
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (prev.priceDate === curr.priceDate) continue;
      if (
        prev.modalPrice == null ||
        curr.modalPrice == null ||
        prev.modalPrice <= 0
      ) {
        continue;
      }
      const delta = curr.modalPrice - prev.modalPrice;
      const percentChange = (delta / prev.modalPrice) * 100;
      trends[curr.id] = {
        direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
        delta,
        percentChange,
        previousDate: prev.priceDate,
      };
    }
  }

  return trends;
}

export function computePointTrend(
  currentValue: number | null,
  previousValue: number | null,
  previousDate: string,
): PriceTrendInfo | null {
  if (
    currentValue == null ||
    previousValue == null ||
    !Number.isFinite(currentValue) ||
    !Number.isFinite(previousValue) ||
    previousValue <= 0
  ) {
    return null;
  }
  const delta = currentValue - previousValue;
  const percentChange = (delta / previousValue) * 100;
  return {
    direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
    delta,
    percentChange,
    previousDate,
  };
}

export function TrendBadge({
  trend,
  compact = false,
}: {
  trend?: PriceTrendInfo | null;
  compact?: boolean;
}) {
  if (!trend) return null;

  const isUp = trend.direction === 'up';
  const isDown = trend.direction === 'down';
  const arrow = isUp ? '▲' : isDown ? '▼' : '•';
  const absDelta = Math.abs(trend.delta);
  const absPct = Math.abs(trend.percentChange).toFixed(1);
  const sign = isUp ? '+' : isDown ? '-' : '';

  const label = compact
    ? `${arrow} ${sign}${absPct}%`
    : `${arrow} ${sign}₹${new Intl.NumberFormat('en-IN', {
        maximumFractionDigits: 0,
      }).format(absDelta)} (${sign}${absPct}%)`;

  return (
    <View
      style={[
        styles.badge,
        isUp && styles.badgeUp,
        isDown && styles.badgeDown,
        !isUp && !isDown && styles.badgeFlat,
      ]}
    >
      <Text
        style={[
          styles.text,
          isUp && styles.textUp,
          isDown && styles.textDown,
          !isUp && !isDown && styles.textFlat,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    marginTop: 4,
    borderWidth: 1,
  },
  badgeUp: {
    backgroundColor: '#E6F4EA',
    borderColor: '#B7DFC2',
  },
  badgeDown: {
    backgroundColor: '#FDECEC',
    borderColor: '#F5C2C0',
  },
  badgeFlat: {
    backgroundColor: '#EEF2EC',
    borderColor: '#D6DFD3',
  },
  text: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  textUp: {
    color: '#157347',
  },
  textDown: {
    color: '#C62828',
  },
  textFlat: {
    color: '#5B6B5A',
  },
});
