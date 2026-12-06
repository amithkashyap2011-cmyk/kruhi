import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { designTokens } from '../theme/tokens';

const C = designTokens.colors;

type CommodityFilter = 'All' | 'Arecanut' | 'Pepper' | 'Coconut' | 'Paddy';
type ForecastHorizon = '7D' | '15D' | '30D' | '3M';

const SAMPLE_GRAPH_SERIES: Record<
  CommodityFilter,
  { label: string; mandi: string; price: number; delta: string; up: boolean }[]
> = {
  All: [
    { label: 'Arecanut (Rashi)', mandi: 'Thirthahalli', price: 52400, delta: '+3.2%', up: true },
    { label: 'Arecanut (Bette)', mandi: 'Shivamogga', price: 48900, delta: '+1.8%', up: true },
    { label: 'Black Pepper', mandi: 'Sirsi', price: 61200, delta: '-1.1%', up: false },
    { label: 'Copra / Coconut', mandi: 'Tiptur', price: 14800, delta: '+4.5%', up: true },
    { label: 'Paddy (Sona)', mandi: 'Davangere', price: 2950, delta: '+0.9%', up: true },
  ],
  Arecanut: [
    { label: 'Rashi', mandi: 'Thirthahalli', price: 52400, delta: '+3.2%', up: true },
    { label: 'Bette', mandi: 'Shivamogga', price: 48900, delta: '+1.8%', up: true },
    { label: 'Chali', mandi: 'Sagar', price: 41200, delta: '-0.6%', up: false },
    { label: 'Gorabalu', mandi: 'Sirsi', price: 36800, delta: '+2.1%', up: true },
  ],
  Pepper: [
    { label: 'Garbled', mandi: 'Sirsi', price: 61200, delta: '-1.1%', up: false },
    { label: 'Ungarbled', mandi: 'Madikeri', price: 58900, delta: '+0.8%', up: true },
    { label: 'Local', mandi: 'Thirthahalli', price: 57400, delta: '+1.4%', up: true },
  ],
  Coconut: [
    { label: 'Ball Copra', mandi: 'Tiptur', price: 14800, delta: '+4.5%', up: true },
    { label: 'Milling Copra', mandi: 'Arsikere', price: 13200, delta: '+2.0%', up: true },
    { label: 'Tender', mandi: 'Tumakuru', price: 3400, delta: '0.0%', up: true },
  ],
  Paddy: [
    { label: 'Sona Masoori', mandi: 'Davangere', price: 2950, delta: '+0.9%', up: true },
    { label: 'Jaya', mandi: 'Mandya', price: 2480, delta: '-0.4%', up: false },
    { label: 'IR-64', mandi: 'Raichur', price: 2620, delta: '+1.2%', up: true },
  ],
};

const COMPARE_MANDIS = [
  {
    name: 'APMC Thirthahalli',
    district: 'Shivamogga',
    commodity: 'Arecanut · Rashi',
    modal: 52400,
    min: 48200,
    max: 54100,
    arrivals: '420 Qtl',
    trend: '+3.2%',
    up: true,
  },
  {
    name: 'APMC Shivamogga',
    district: 'Shivamogga',
    commodity: 'Arecanut · Rashi',
    modal: 50800,
    min: 46500,
    max: 52600,
    arrivals: '1,180 Qtl',
    trend: '+1.8%',
    up: true,
  },
  {
    name: 'APMC Sagar',
    district: 'Shivamogga',
    commodity: 'Arecanut · Rashi',
    modal: 49600,
    min: 45800,
    max: 51400,
    arrivals: '640 Qtl',
    trend: '-0.6%',
    up: false,
  },
  {
    name: 'APMC Sirsi',
    district: 'Uttara Kannada',
    commodity: 'Arecanut · Rashi',
    modal: 51200,
    min: 47900,
    max: 53000,
    arrivals: '530 Qtl',
    trend: '+2.1%',
    up: true,
  },
];

const FORECAST_HORIZONS: Record<
  ForecastHorizon,
  {
    label: string;
    projected: number;
    low: number;
    high: number;
    changePct: string;
    confidence: number;
    signal: 'HOLD' | 'SELL IN BATCHES' | 'SELL NOW';
    summary: string;
    points: { label: string; value: number; isForecast?: boolean }[];
  }
> = {
  '7D': {
    label: '7 Days',
    projected: 53100,
    low: 51900,
    high: 54200,
    changePct: '+1.3%',
    confidence: 82,
    signal: 'HOLD',
    summary: 'Steady arrivals expected this week with mild upward bias.',
    points: [
      { label: 'D-6', value: 51200 },
      { label: 'D-3', value: 51800 },
      { label: 'Today', value: 52400 },
      { label: '+3D', value: 52750, isForecast: true },
      { label: '+7D', value: 53100, isForecast: true },
    ],
  },
  '15D': {
    label: '15 Days',
    projected: 54200,
    low: 52300,
    high: 55900,
    changePct: '+3.4%',
    confidence: 76,
    signal: 'HOLD',
    summary: 'Festival buyer restocking likely to support higher bids.',
    points: [
      { label: 'W-2', value: 50600 },
      { label: 'W-1', value: 51500 },
      { label: 'Today', value: 52400 },
      { label: '+7D', value: 53100, isForecast: true },
      { label: '+15D', value: 54200, isForecast: true },
    ],
  },
  '30D': {
    label: '30 Days',
    projected: 54900,
    low: 52000,
    high: 57200,
    changePct: '+4.8%',
    confidence: 69,
    signal: 'SELL IN BATCHES',
    summary: 'Gradual climb projected; splitting lots reduces storage risk.',
    points: [
      { label: 'M-2', value: 49400 },
      { label: 'M-1', value: 50900 },
      { label: 'Today', value: 52400 },
      { label: '+15D', value: 54200, isForecast: true },
      { label: '+30D', value: 54900, isForecast: true },
    ],
  },
  '3M': {
    label: '3 Months',
    projected: 53600,
    low: 49800,
    high: 56800,
    changePct: '+2.3%',
    confidence: 58,
    signal: 'SELL IN BATCHES',
    summary: 'Wider seasonal band as peak harvest arrivals enter mandis.',
    points: [
      { label: 'M-2', value: 49400 },
      { label: 'Today', value: 52400 },
      { label: '+1M', value: 54900, isForecast: true },
      { label: '+2M', value: 54300, isForecast: true },
      { label: '+3M', value: 53600, isForecast: true },
    ],
  },
};

function formatInr(val: number) {
  return `₹${val.toLocaleString('en-IN')}`;
}

export function AllMandiOverviewGraphUi() {
  const [filter, setFilter] = useState<CommodityFilter>('All');
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  const series = SAMPLE_GRAPH_SERIES[filter];
  const activeItem = series[selectedIdx] ?? series[0];
  const maxVal = Math.max(1, ...series.map((s) => s.price));

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.eyebrow}>ALL-MARKET GRAPH · UI PREVIEW</Text>
          <Text style={styles.title}>All Crops &amp; Mandis Graph</Text>
          <Text style={styles.subtitle}>
            Tap any bar or crop chip to inspect price movement across mandis.
          </Text>
        </View>
        <View style={styles.previewBadge}>
          <Text style={styles.previewBadgeText}>UI ONLY</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
        <View style={styles.chipRow}>
          {(['All', 'Arecanut', 'Pepper', 'Coconut', 'Paddy'] as CommodityFilter[]).map((item) => {
            const active = filter === item;
            return (
              <Pressable
                key={item}
                onPress={() => {
                  setFilter(item);
                  setSelectedIdx(0);
                }}
                accessibilityRole="button"
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item}</Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.chartBox}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.barStage}>
            {series.map((item, idx) => {
              const barH = Math.max(22, Math.round((item.price / maxVal) * 110));
              const isSelected = idx === selectedIdx;
              return (
                <Pressable
                  key={`${item.label}-${item.mandi}`}
                  onPress={() => setSelectedIdx(idx)}
                  accessibilityRole="button"
                  style={styles.barCol}
                >
                  <Text style={styles.barValue}>{formatInr(item.price)}</Text>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: barH,
                        backgroundColor: isSelected ? C.forestDeep : C.accent,
                      },
                    ]}
                  />
                  <Text
                    style={[styles.barLabel, isSelected && styles.barLabelActive]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                  <Text style={styles.barSubLabel} numberOfLines={1}>
                    {item.mandi}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {activeItem ? (
        <View style={styles.selectedStrip}>
          <View style={{ flex: 1 }}>
            <Text style={styles.selectedTitle}>
              {activeItem.label} · {activeItem.mandi}
            </Text>
            <Text style={styles.selectedSub}>Selected observation (sample UI data)</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.selectedPrice}>{formatInr(activeItem.price)}</Text>
            <Text
              style={[
                styles.deltaText,
                { color: activeItem.up ? C.green : C.red },
              ]}
            >
              {activeItem.delta}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function CompareMandisUi() {
  const [mandiAIdx, setMandiAIdx] = useState<number>(0);
  const [mandiBIdx, setMandiBIdx] = useState<number>(1);

  const mandiA = COMPARE_MANDIS[mandiAIdx];
  const mandiB = COMPARE_MANDIS[mandiBIdx];
  const diff = mandiA.modal - mandiB.modal;
  const maxModal = Math.max(mandiA.modal, mandiB.modal, 1);

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.eyebrow}>MANDI COMPARISON · UI PREVIEW</Text>
          <Text style={styles.title}>Compare Different Mandis</Text>
          <Text style={styles.subtitle}>
            Side-by-side modal rate, range, and arrivals between two markets.
          </Text>
        </View>
        <View style={styles.previewBadge}>
          <Text style={styles.previewBadgeText}>UI ONLY</Text>
        </View>
      </View>

      <Text style={styles.selectorLabel}>MANDI A</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.chipRow}>
          {COMPARE_MANDIS.map((m, i) => {
            const active = i === mandiAIdx;
            return (
              <Pressable
                key={`a-${m.name}`}
                onPress={() => setMandiAIdx(i)}
                accessibilityRole="button"
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {m.name.replace('APMC ', '')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <Text style={[styles.selectorLabel, { marginTop: 10 }]}>MANDI B</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.chipRow}>
          {COMPARE_MANDIS.map((m, i) => {
            const active = i === mandiBIdx;
            return (
              <Pressable
                key={`b-${m.name}`}
                onPress={() => setMandiBIdx(i)}
                accessibilityRole="button"
                style={[styles.chip, active && styles.chipActiveBlue]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {m.name.replace('APMC ', '')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.compareGrid}>
        {[
          { item: mandiA, tag: 'MANDI A', tint: C.forestDeep },
          { item: mandiB, tag: 'MANDI B', tint: C.blue },
        ].map(({ item, tag, tint }) => (
          <View key={tag} style={styles.compareCol}>
            <Text style={[styles.compareTag, { color: tint }]}>{tag}</Text>
            <Text style={styles.compareMandiName} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.compareDistrict}>{item.district}</Text>
            <Text style={[styles.comparePrice, { color: tint }]}>
              {formatInr(item.modal)}
            </Text>
            <View style={styles.compareBarTrack}>
              <View
                style={[
                  styles.compareBarFill,
                  {
                    width: `${Math.round((item.modal / maxModal) * 100)}%`,
                    backgroundColor: tint,
                  },
                ]}
              />
            </View>
            <Text style={styles.compareMeta}>
              Range: {formatInr(item.min)} – {formatInr(item.max)}
            </Text>
            <Text style={styles.compareMeta}>Arrivals: {item.arrivals}</Text>
            <Text
              style={[
                styles.deltaText,
                { marginTop: 4, color: item.up ? C.green : C.red },
              ]}
            >
              {item.trend} vs prev
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.diffBanner}>
        <Feather name="repeat" size={15} color={C.accentText} />
        <Text style={styles.diffBannerText}>
          {diff === 0
            ? 'Both mandis are currently at the same modal rate.'
            : `${diff > 0 ? mandiA.name : mandiB.name} is higher by ${formatInr(Math.abs(diff))}/qtl`}
        </Text>
      </View>
    </View>
  );
}

export function ForecastDesignUi() {
  const [horizon, setHorizon] = useState<ForecastHorizon>('15D');
  const active = FORECAST_HORIZONS[horizon];
  const maxPt = Math.max(1, ...active.points.map((p) => p.value));
  const minPt = Math.min(...active.points.map((p) => p.value));
  const span = Math.max(1, maxPt - minPt);

  return (
    <View style={styles.forecastCard}>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.forecastEyebrow}>AI PRICE FORECAST DESIGN · UI PREVIEW</Text>
          <Text style={styles.forecastTitle}>Price Outlook &amp; Sell/Hold</Text>
        </View>
        <View style={styles.forecastSignalPill}>
          <Text style={styles.forecastSignalText}>{active.signal}</Text>
        </View>
      </View>

      <View style={styles.horizonRow}>
        {(['7D', '15D', '30D', '3M'] as ForecastHorizon[]).map((h) => {
          const isSelected = horizon === h;
          return (
            <Pressable
              key={h}
              onPress={() => setHorizon(h)}
              accessibilityRole="button"
              style={[styles.horizonBtn, isSelected && styles.horizonBtnActive]}
            >
              <Text
                style={[
                  styles.horizonBtnText,
                  isSelected && styles.horizonBtnTextActive,
                ]}
              >
                {FORECAST_HORIZONS[h].label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.forecastHeroBox}>
        <View style={{ flex: 1 }}>
          <Text style={styles.forecastMetaLabel}>PROJECTED MODAL ({active.label.toUpperCase()})</Text>
          <Text style={styles.forecastBigPrice}>{formatInr(active.projected)}</Text>
          <Text style={styles.forecastRangeText}>
            Expected band: {formatInr(active.low)} – {formatInr(active.high)}
          </Text>
        </View>
        <View style={styles.confidenceBox}>
          <Text style={styles.confidenceNum}>{active.confidence}%</Text>
          <Text style={styles.confidenceLabel}>CONFIDENCE</Text>
        </View>
      </View>

      {/* Trajectory Visual */}
      <View style={styles.trajectoryBox}>
        <Text style={styles.trajectoryTitle}>HISTORICAL → FORECAST TRAJECTORY</Text>
        <View style={styles.trajectoryRow}>
          {active.points.map((pt) => {
            const h = 24 + Math.round(((pt.value - minPt) / span) * 64);
            return (
              <View key={pt.label} style={styles.trajectoryCol}>
                <Text style={styles.trajectoryVal}>{formatInr(pt.value)}</Text>
                <View
                  style={[
                    styles.trajectoryBar,
                    {
                      height: h,
                      backgroundColor: pt.isForecast ? C.accent : 'rgba(255,255,255,0.45)',
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.trajectoryLabel,
                    pt.isForecast && { color: C.accent, fontWeight: '900' },
                  ]}
                >
                  {pt.label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.driverRow}>
        {[
          { icon: 'truck' as const, label: 'Arrivals: Moderate' },
          { icon: 'cloud-rain' as const, label: 'Weather: Dry' },
          { icon: 'trending-up' as const, label: `Change: ${active.changePct}` },
        ].map((d) => (
          <View key={d.label} style={styles.driverChip}>
            <Feather name={d.icon} size={11} color={C.accent} />
            <Text style={styles.driverText}>{d.label}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.forecastSummary}>{active.summary}</Text>
      <Text style={styles.forecastDisclaimer}>
        Design-only UI preview. Model logic and live forecast values will be connected separately.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    marginBottom: 15,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  eyebrow: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    color: C.text,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 3,
  },
  subtitle: {
    color: C.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  previewBadge: {
    backgroundColor: C.accentLight,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  previewBadgeText: {
    color: C.accentText,
    fontSize: 9,
    fontWeight: '900',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 7,
    paddingVertical: 4,
  },
  chip: {
    backgroundColor: C.background,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: {
    backgroundColor: C.forestDeep,
    borderColor: C.forestDeep,
  },
  chipActiveBlue: {
    backgroundColor: C.blue,
    borderColor: C.blue,
  },
  chipText: {
    color: C.text,
    fontSize: 11,
    fontWeight: '800',
  },
  chipTextActive: {
    color: C.white,
  },
  chartBox: {
    marginTop: 12,
    backgroundColor: C.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
  },
  barStage: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  barCol: {
    width: 78,
    alignItems: 'center',
  },
  barValue: {
    color: C.text,
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 5,
  },
  barFill: {
    width: 28,
    borderRadius: 8,
  },
  barLabel: {
    color: C.text,
    fontSize: 10,
    fontWeight: '700',
    marginTop: 6,
    textAlign: 'center',
  },
  barLabelActive: {
    color: C.forestDeep,
    fontWeight: '900',
  },
  barSubLabel: {
    color: C.muted,
    fontSize: 9,
    marginTop: 1,
    textAlign: 'center',
  },
  selectedStrip: {
    marginTop: 12,
    backgroundColor: C.accentLight,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectedTitle: {
    color: C.accentText,
    fontSize: 12,
    fontWeight: '900',
  },
  selectedSub: {
    color: C.mutedStrong,
    fontSize: 10,
    marginTop: 2,
  },
  selectedPrice: {
    color: C.forestDeep,
    fontSize: 17,
    fontWeight: '900',
  },
  deltaText: {
    fontSize: 11,
    fontWeight: '900',
  },
  selectorLabel: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginTop: 12,
    marginBottom: 4,
  },
  compareGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  compareCol: {
    flex: 1,
    backgroundColor: C.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
  },
  compareTag: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  compareMandiName: {
    color: C.text,
    fontSize: 13,
    fontWeight: '900',
    marginTop: 3,
  },
  compareDistrict: {
    color: C.muted,
    fontSize: 10,
    marginTop: 1,
  },
  comparePrice: {
    fontSize: 20,
    fontWeight: '900',
    marginTop: 8,
  },
  compareBarTrack: {
    height: 6,
    borderRadius: 4,
    backgroundColor: C.border,
    marginTop: 8,
    marginBottom: 8,
    overflow: 'hidden',
  },
  compareBarFill: {
    height: 6,
    borderRadius: 4,
  },
  compareMeta: {
    color: C.mutedStrong,
    fontSize: 10,
    marginTop: 2,
  },
  diffBanner: {
    marginTop: 12,
    backgroundColor: C.accentLight,
    borderRadius: 12,
    padding: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  diffBannerText: {
    color: C.accentText,
    fontSize: 11,
    fontWeight: '800',
    flex: 1,
  },
  forecastCard: {
    backgroundColor: C.forestDeep,
    borderRadius: 22,
    padding: 18,
    marginBottom: 15,
  },
  forecastEyebrow: {
    color: C.accent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  forecastTitle: {
    color: C.white,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 3,
  },
  forecastSignalPill: {
    backgroundColor: C.accent,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  forecastSignalText: {
    color: C.accentText,
    fontSize: 10,
    fontWeight: '900',
  },
  horizonRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 14,
  },
  horizonBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  horizonBtnActive: {
    backgroundColor: C.accent,
  },
  horizonBtnText: {
    color: C.greenTextLight,
    fontSize: 11,
    fontWeight: '800',
  },
  horizonBtnTextActive: {
    color: C.accentText,
    fontWeight: '900',
  },
  forecastHeroBox: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 14,
    padding: 14,
  },
  forecastMetaLabel: {
    color: C.greenTextLight,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  forecastBigPrice: {
    color: C.white,
    fontSize: 28,
    fontWeight: '900',
    marginTop: 4,
  },
  forecastRangeText: {
    color: C.greenTextBright,
    fontSize: 11,
    marginTop: 3,
  },
  confidenceBox: {
    backgroundColor: 'rgba(141, 204, 81, 0.18)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  confidenceNum: {
    color: C.accent,
    fontSize: 18,
    fontWeight: '900',
  },
  confidenceLabel: {
    color: C.greenTextLight,
    fontSize: 8,
    fontWeight: '800',
    marginTop: 2,
  },
  trajectoryBox: {
    marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 12,
  },
  trajectoryTitle: {
    color: C.greenTextLight,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 10,
  },
  trajectoryRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  trajectoryCol: {
    flex: 1,
    alignItems: 'center',
  },
  trajectoryVal: {
    color: C.white,
    fontSize: 9,
    fontWeight: '700',
    marginBottom: 4,
  },
  trajectoryBar: {
    width: 22,
    borderRadius: 6,
  },
  trajectoryLabel: {
    color: C.greenTextLight,
    fontSize: 9,
    marginTop: 5,
  },
  driverRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  driverChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  driverText: {
    color: C.white,
    fontSize: 10,
    fontWeight: '700',
  },
  forecastSummary: {
    color: C.greenTextBright,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
  },
  forecastDisclaimer: {
    color: C.greenTextMuted,
    fontSize: 9,
    marginTop: 8,
  },
});
