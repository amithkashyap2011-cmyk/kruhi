import { designTokens } from './src/theme/tokens';
import { AiAssistantScreen } from './src/screens/AiAssistantScreen';
import { SwipeOnboardingScreen } from './src/screens/SwipeOnboardingScreen';
import { SuperAppModuleScreen, SuperAppSecondaryNav } from './src/components/SuperAppModules';
import { FarmManagementScreen } from './src/screens/FarmManagementScreen';
import { AuthScreen, AuthMode } from './src/screens/AuthScreen';
import { MandisScreen } from './src/screens/MandisScreen';
import { LocationFilterDropdowns } from './src/components/LocationFilterDropdowns';
import { CategoryFilterBar } from './src/components/CategoryFilterBar';
import { CompactPaginationBar } from './src/components/CompactPaginationBar';
import {
  COMMODITY_CATEGORIES,
  CommodityCategoryFilter,
  classifyCommodityCategory,
} from './src/utils/commodityCategories';
import { WalletModal, UserTier } from './src/components/WalletModal';
import {
  AllMandiOverviewGraphUi,
  CompareMandisUi,
  ForecastDesignUi,
} from './src/components/MarketAnalyticsUi';
import { PriceMovementAlert } from './src/components/PriceMovementAlert';
import {
  PriceTrendInfo,
  TrendBadge,
  computePointTrend,
  computePriceTrends,
} from './src/components/PriceTrendBadge';
// KRUSHIK MOBILE EXPERIENCE V1
import React, { useEffect, useMemo, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {

  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  Share,
  useWindowDimensions,
} from 'react-native';
import { GOLDEN_RATIO, GOLDEN_SPACING, GOLDEN_LAYOUT, GOLDEN_RADII, GOLDEN_TYPE_SCALE } from './src/theme/goldenRatio';

type Tab = 'Home' | 'Markets' | 'Mandis' | 'Farm' | 'Trade' | 'Marketplace' | 'Help' | 'Watchlist' | 'Trends' | 'Alerts' | 'Assistant' | 'Profile' | 'Auth';


type TrendPoint = {
  periodStart: string;
  averageModalPrice: number | null;
  minimumModalPrice: number | null;
  maximumModalPrice: number | null;
  observationCount: number;
  pendingCount: number;
  verifiedCount: number;
  agmarknetCount: number;
  kramaCount: number;
};

type TrendResponse = {
  success: boolean;
  points: TrendPoint[];
  periodCount: number;
  totalObservations: number;
  verifiedObservations: number;
  sufficientHistory: boolean;
  historyNotice: string | null;
  verificationNotice: string;
  currency: string;
  priceUnit: string | null;
  unitDisclosure: string;
  source: string;
  dataDisclaimer: string;
};

type AgmarknetDailyHistoryRecord = {
  observationDate: string;
  market: string;
  commodity: string;
  variety: string;
  price: number | null;
  rawValue: string | number | null;
  priceStatus: 'reported' | 'not_reported';
  currency: string;
  unit: string;
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  rawResponseSha256: string;
};

type AgmarknetDailyHistoryResponse = {
  success: boolean;
  totalObservations: number;
  reportedCount: number;
  notReportedCount: number;
  units: string[];
  records: AgmarknetDailyHistoryRecord[];
  semantics?: string;
  disclaimer?: string;
};

type MamcosHistoryRecord = {
  observationDate: string;
  branch: string;
  branchSource?: string;
  commodity: string;
  variety: string;
  varietySource?: string;
  minimumPrice: number;
  maximumPrice: number;
  averagePrice: number | null;
  currency: string;
  unit: string;
  validationStatus: string;
  validationIssues?: string[];
};

type MamcosHistoryResponse = {
  success: boolean;
  totalObservations: number;
  completeAverageCount: number;
  missingAverageCount: number;
  source: string;
  unit: string;
  priceSemantics: string;
  records: MamcosHistoryRecord[];
};

type MonthlyForecastRecord = {
  series: string;
  targetPeriod: string;
  latestCompletedObservation: string;
  latestCompletedPrice: number;
  forecastPrice: number;
  unit: string;
  selectedModel: string;
  selectedModelLabel: string;
  backtestMetrics: {
    mae: number;
    rmse?: number;
    mape_percent?: number;
    bias?: number;
    direction_accuracy_percent?: number;
    forecast_count?: number;
  };
  historicalMaeReferenceBand: {
    lower: number;
    upper: number;
    width_basis: string;
    is_statistical_prediction_interval: boolean;
  } | null;
  trainingObservations: number;
  forecastStatus: string;
};

type MonthlyForecastResponse = {
  success: boolean;
  forecastType: string;
  forecastStatus: string;
  generatedAtUtc: string;
  forecastRunId: string;
  evaluationId: string;
  market: string;
  commodity: string;
  source: string;
  latestCompletedMonth: string;
  targetMonth: string;
  forecastHorizonMonths: number;
  targetMonthHasPartialSourceObservations: boolean;
  currency: string;
  unit: string;
  forecastCount: number;
  forecasts: MonthlyForecastRecord[];
  skippedSeries: { series: string; reason: string }[];
  disclaimer: string;
  referenceBandDisclosure: string;
};

type PriceRecord = {
  id: string;
  market: string;
  taluk?: string | null;
  district: string | null;
  state: string | null;
  pincode?: string | null;
  category?: string | null;
  commodity: string;
  variety: string | null;
  grade: string | null;
  priceDate: string;
  minimumPrice: number | null;
  maximumPrice: number | null;
  modalPrice: number | null;
  priceUnit: string | null;
  source: string;
  sourceUrl: string | null;
  verifiedAt: string | null;
  verificationStatus: string;
};

type WatchlistItem = {
  key: string;
  commodity: string;
  market: string;
  recordId?: string;
  variety?: string | null;
  grade?: string | null;
  source?: string;
  priceDate?: string;
};

const WATCHLIST_STORAGE_KEY = 'krushik-ai-watchlist-v1';

function makeWatchlistKey(record: PriceRecord) {
  return record.id;
}


const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  'http:' + '/' + '/' + '127.0.0.1:3001/api/v1'
).replace(/\/+$/, '');

function formatPrice(value: number | null) {
  if (value === null || !Number.isFinite(value)) return '—';
  return '₹' + new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(value);
}

function formatPriceDate(value: string) {
  if (!value) return 'Date not available';
  const date = new Date(value + 'T00:00:00');
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function PriceCard({
  record,
  trend,
  isSaved,
  watchlistReady,
  onToggleWatchlist,
  onContact,
}: {
  record: PriceRecord;
  trend?: PriceTrendInfo | null;
  isSaved: boolean;
  watchlistReady: boolean;
  onToggleWatchlist: () => void;
  onContact?: () => void;
}) {
  return (
    <View style={styles.priceCard}>
      <View style={styles.priceCardTop}>
        <View style={styles.remainingInline01}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <Text style={styles.priceCommodity}>{record.commodity}</Text>
            {record.variety ? (
              <View style={{ backgroundColor: COLORS.background, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: COLORS.border }}>
                <Text style={{ color: COLORS.green, fontSize: 10, fontWeight: '800' }}>{record.variety}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.priceMarket}>{record.market}</Text>
          <Text style={styles.priceLocation}>
            {[record.taluk, record.district, record.state].filter(Boolean).join(', ')}
          </Text>
        </View>
        <View style={styles.verifiedPill}>
          <Text style={styles.verifiedText}>✓ VERIFIED</Text>
        </View>
      </View>

      <View style={[styles.priceValueRow, { backgroundColor: COLORS.background, borderRadius: 14, padding: 12, marginTop: 14, borderTopWidth: 0 }]}>
        <View style={styles.priceValueBlock}>
          <Text style={styles.priceValueLabel}>LATEST PRICE</Text>
          <Text style={styles.priceValue}>{formatPrice(record.modalPrice)}</Text>
          <TrendBadge trend={trend} />
        </View>
        <View style={styles.priceRangeBlock}>
          <Text style={styles.priceValueLabel}>DAY'S RANGE</Text>
          <Text style={styles.priceRange}>
            {formatPrice(record.minimumPrice)} – {formatPrice(record.maximumPrice)}
          </Text>
          {record.priceUnit ? (
            <Text style={[styles.priceSource, { marginTop: 4 }]}>{record.priceUnit}</Text>
          ) : null}
        </View>
      </View>

      <View style={[styles.priceCardFooter, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }]}>
        <Text style={styles.priceSource}>
          Updated {formatPriceDate(record.priceDate)} · {record.source}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <Pressable
          disabled={!watchlistReady}
          onPress={onToggleWatchlist}
          style={[
            styles.saveAction,
            { flex: 1, alignSelf: 'stretch', marginTop: 0 },
            isSaved && styles.saveActionSaved,
            !watchlistReady && styles.saveActionDisabled,
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            isSaved ? 'Remove from watchlist' : 'Save to watchlist'
          }
        >
          <Text
            style={[
              styles.saveActionText,
              isSaved && styles.saveActionTextSaved,
            ]}
          >
            {isSaved ? '✓ Saved' : '＋ Save'}
          </Text>
        </Pressable>
        {onContact ? (
          <Pressable
            onPress={onContact}
            style={[styles.saveAction, { flex: 1, alignSelf: 'stretch', marginTop: 0, backgroundColor: COLORS.background }]}
            accessibilityRole="button"
            accessibilityLabel="Need help or contact support"
          >
            <Text style={[styles.saveActionText, { color: COLORS.text }]}>
              Need Help?
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}



const COLORS = designTokens.colors;

const tabs: { name: Tab; symbol: string }[] = [
  { name: 'Home', symbol: '⌂' },
  { name: 'Markets', symbol: '▥' },
  { name: 'Trends', symbol: '↗' },
  { name: 'Help', symbol: '?' },
];

function SectionTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={styles.sectionTitle}>
      <Text style={styles.sectionHeading}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
    </View>
  );
}

function EmptyState({
  symbol,
  title,
  description,
}: {
  symbol: string;
  title: string;
  description: string;
}) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Text style={styles.emptySymbol}>{symbol}</Text>
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDescription}>{description}</Text>
    </View>
  );
}

function ProfileSettingsScreen({
  onOpenAuth,
}: {
  onOpenAuth: (mode: AuthMode) => void;
}) {
  return (
    <View>
      <View style={styles.contentCard}>
        <Text style={styles.terraEyebrowLight}>YOUR WORKSPACE</Text>
        <Text style={styles.terraSectionTitle}>Profile & Settings</Text>
        <Text style={styles.terraSectionSubtitle}>
          Your KRUSHIK AI account and application information.
        </Text>
      </View>

      <View style={styles.contentCard}>
        <Text style={styles.terraSectionTitle}>Account access</Text>
        <Text style={styles.terraSectionSubtitle}>
          Sign in, create a new account, or recover your password.
        </Text>
        <View style={styles.profileAuthActions}>
          <Pressable
            onPress={() => onOpenAuth('login')}
            accessibilityRole="button"
            style={styles.profileAuthPrimary}
          >
            <Text style={styles.profileAuthPrimaryText}>Sign In</Text>
          </Pressable>
          <Pressable
            onPress={() => onOpenAuth('register')}
            accessibilityRole="button"
            style={styles.profileAuthSecondary}
          >
            <Text style={styles.profileAuthSecondaryText}>Create Account</Text>
          </Pressable>
        </View>
        <Pressable
          onPress={() => onOpenAuth('forgot')}
          accessibilityRole="button"
          style={styles.profileForgotLink}
        >
          <Text style={styles.profileForgotLinkText}>Forgot password?</Text>
        </Pressable>
      </View>

      <View style={styles.contentCard}>
        <Text style={styles.terraSectionTitle}>Application</Text>
        <Text style={styles.terraSectionSubtitle}>KRUSHIK AI</Text>
        <Text style={styles.terraDataNote}>
          Smarter Farming. Better Futures.
        </Text>
        <Text style={styles.terraDataNote}>Version 0.1.0</Text>
      </View>
    </View>
  );
}

function HomeScreen({
  navigate,
  records,
  trendMap,
  loading,
  error,
  onRefresh,
  watchlist,
  walletBalance,
  userTier,
  onOpenWallet,
  onQuickTopUp,
  onOpenCategory,
}: {
  navigate: (tab: Tab) => void;
  records: PriceRecord[];
  trendMap: Record<string, PriceTrendInfo>;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  watchlist: WatchlistItem[];
  walletBalance: number;
  userTier: UserTier;
  onOpenWallet: () => void;
  onQuickTopUp: (amount: number) => void;
  onOpenCategory: (category: CommodityCategoryFilter) => void;
}) {
  const { width: viewportWidth } = useWindowDimensions();
  const isCompactScreen = viewportWidth < 360;
  const [showDataNote, setShowDataNote] = useState(false);
  const [topUpToast, setTopUpToast] = useState<string | null>(null);
  const [activityDay, setActivityDay] = useState<'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT'>('THU');

  const shortcuts = [
    { tab: 'Mandis' as Tab, symbol: '▦', title: 'Mandi Prices', detail: 'Search & filter all markets' },
    { tab: 'Trends' as Tab, symbol: '⌁', title: 'Sell / Hold Graph', detail: 'Compare old vs future price' },
    { tab: 'Farm' as Tab, symbol: '⌂', title: 'My Farm', detail: 'Fields & crop records' },
    { tab: 'Trade' as Tab, symbol: '⇄', title: 'Trade & Buyers', detail: 'Direct offers & enquiries' },
  ];

  const bestRecord = useMemo(() => {
    const withPrice = records.filter(
      (r) => r.modalPrice !== null && Number.isFinite(r.modalPrice),
    );
    if (withPrice.length === 0) return records[0] ?? null;
    return withPrice.reduce((best, cur) =>
      (cur.modalPrice ?? 0) > (best.modalPrice ?? 0) ? cur : best,
    );
  }, [records]);

  const uniqueMandiCount = useMemo(
    () => new Set(records.map((r) => r.market).filter(Boolean)).size,
    [records],
  );

  const locationLabel = bestRecord
    ? [bestRecord.district, bestRecord.state].filter(Boolean).join(', ') || bestRecord.market
    : 'Karnataka';

  const triggerQuickTopUp = (amount: number) => {
    onQuickTopUp(amount);
    setTopUpToast(`+₹${amount} added (UI Preview)`);
  };

  return (
    <>
      {/* 1. Location Pill + Wallet Pill + Refresh */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        <Pressable
          onPress={() => navigate('Mandis')}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 }}
        >
          <Feather name="map-pin" size={12} color={COLORS.green} />
          <Text style={{ color: COLORS.text, fontSize: 11, fontWeight: '800' }} numberOfLines={1}>
            {locationLabel}{bestRecord?.commodity ? ` · ${bestRecord.commodity}` : ''}
          </Text>
        </Pressable>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable
            onPress={onOpenWallet}
            accessibilityRole="button"
            accessibilityLabel="Open wallet and plans"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.forestDeep, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 }}
          >
            <Feather name="credit-card" size={12} color={COLORS.accent} />
            <Text style={{ color: COLORS.white, fontSize: 11, fontWeight: '900' }}>
              ₹{walletBalance.toLocaleString('en-IN')}
            </Text>
            <View style={{ backgroundColor: COLORS.accent, borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 }}>
              <Text style={{ color: COLORS.accentText, fontSize: 8, fontWeight: '900' }}>
                {userTier === 'pro' ? 'PRO' : 'FREE'}
              </Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh market prices"
            onPress={onRefresh}
            style={styles.terraRefreshButton}
          >
            <Text style={styles.terraRefreshSymbol}>↻</Text>
          </Pressable>
        </View>
      </View>

      {/* 2. Compact Hero */}
      <View style={[styles.terraHero, { marginBottom: 14 }]}>
        <View style={styles.terraHeroTop}>
          <Text style={styles.terraEyebrow}>NAMASKARA FARMER</Text>
          <Text style={styles.terraHeroIndex}>{records.length} VERIFIED PRICES</Text>
        </View>

        <Text style={styles.terraHeroTitle}>
          Your market.{'\n'}Your next move.
        </Text>

        <View style={styles.terraFieldVisual}>
          <View style={styles.terraFieldCircleOuter}>
            <View style={styles.terraFieldCircleMiddle}>
              <View style={styles.terraFieldCircleInner}>
                <Text style={styles.terraFieldSymbol}>✳</Text>
              </View>
            </View>
          </View>
          <View style={styles.terraFieldCopy}>
            <Text style={styles.terraFieldKicker}>FIELD TO MARKET</Text>
            <Text style={styles.terraFieldHeading}>Best rates &amp; sell/hold insight</Text>
            <Text style={styles.terraFieldCaption}>Updated mandi prices in simple language.</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => navigate('Mandis')}
          style={styles.terraHeroButton}
        >
          <Text style={styles.terraHeroButtonText}>Explore all mandi prices</Text>
          <Text style={styles.terraHeroButtonArrow}>↗</Text>
        </Pressable>
      </View>

      {/* 3. Today's Market Pulse (Dynamic KPI Strip) */}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <Pressable
          onPress={() => navigate('Mandis')}
          accessibilityRole="button"
          style={{ flex: 1, backgroundColor: COLORS.surface, borderRadius: 15, borderWidth: 1, borderColor: COLORS.border, padding: 11 }}
        >
          <Text style={{ color: COLORS.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 }}>MANDIS LIVE</Text>
          <Text style={{ color: COLORS.forestDeep, fontSize: 18, fontWeight: '900', marginTop: 3 }}>{uniqueMandiCount}</Text>
        </Pressable>
        <Pressable
          onPress={() => navigate('Mandis')}
          accessibilityRole="button"
          style={{ flex: 1.3, backgroundColor: COLORS.surface, borderRadius: 15, borderWidth: 1, borderColor: COLORS.border, padding: 11 }}
        >
          <Text style={{ color: COLORS.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 }}>TOP MODAL RATE</Text>
          <Text style={{ color: COLORS.green, fontSize: 18, fontWeight: '900', marginTop: 3 }} numberOfLines={1}>
            {bestRecord ? formatPrice(bestRecord.modalPrice) : '—'}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => navigate('Watchlist')}
          accessibilityRole="button"
          style={{ flex: 1, backgroundColor: COLORS.surface, borderRadius: 15, borderWidth: 1, borderColor: COLORS.border, padding: 11 }}
        >
          <Text style={{ color: COLORS.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 }}>SAVED CROPS</Text>
          <Text style={{ color: COLORS.forestDeep, fontSize: 18, fontWeight: '900', marginTop: 3 }}>{watchlist.length}</Text>
        </Pressable>
      </View>

      <PriceMovementAlert
        records={records}
        trendMap={trendMap}
        onOpenTrends={() => navigate('Trends')}
        onOpenMandis={() => navigate('Mandis')}
      />

      {/* 3b. Activity Overview Card (Scheduled verification & sync windows) */}
      <View
        style={{
          backgroundColor: '#eef9e3',
          borderRadius: 20,
          borderWidth: 1,
          borderColor: '#dfecd7',
          padding: 16,
          marginBottom: 14,
        }}
      >
        <Text style={{ color: '#141d15', fontSize: 16, fontWeight: '800', letterSpacing: -0.2 }}>
          Activity Overview
        </Text>
        <Text style={{ color: '#677568', fontSize: 12, marginTop: 2, marginBottom: 12 }}>
          Scheduled verification &amp; sync windows
        </Text>

        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 4,
            marginBottom: 12,
          }}
        >
          {(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const).map((day) => {
            const active = activityDay === day;
            return (
              <Pressable
                key={day}
                onPress={() => setActivityDay(day)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: 7,
                  paddingHorizontal: 4,
                  borderRadius: 16,
                  backgroundColor: active ? '#42b72a' : 'transparent',
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '800',
                    color: active ? '#ffffff' : '#677568',
                  }}
                >
                  {day}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={{ gap: 10 }}>
          {([
            { title: 'APMC Price Verification', time: '09:00 – 10:00', target: 'Mandis' as Tab },
            { title: 'MAMCOS Branch Sync', time: '14:00 – 15:00', target: 'Trends' as Tab },
          ]).map((slot) => (
            <Pressable
              key={slot.title}
              onPress={() => navigate(slot.target)}
              accessibilityRole="button"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff',
                borderRadius: 16,
                borderWidth: 1,
                borderColor: '#e4ece0',
                paddingVertical: 13,
                paddingHorizontal: 14,
              }}
            >
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ color: '#141d15', fontSize: 14, fontWeight: '800' }}>
                  {slot.title}
                </Text>
                <Text style={{ color: '#677568', fontSize: 12, marginTop: 2 }}>
                  {slot.time}
                </Text>
              </View>
              <View
                style={{
                  paddingHorizontal: 11,
                  paddingVertical: 5,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: '#e2e9de',
                  backgroundColor: '#ffffff',
                }}
              >
                <Text style={{ color: '#677568', fontSize: 11, fontWeight: '800' }}>
                  {activityDay}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>

      {/* 4. Krushik Wallet & Membership Card (Free / Paid / Top-Up) */}
      <View style={{ backgroundColor: COLORS.surface, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={styles.terraEyebrowLight}>KRUSHIK WALLET &amp; PLANS</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
              <Text style={{ color: COLORS.forestDeep, fontSize: 22, fontWeight: '900' }}>
                ₹{walletBalance.toLocaleString('en-IN')}
              </Text>
              <View style={{ backgroundColor: userTier === 'pro' ? COLORS.accent : COLORS.greenLight, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
                <Text style={{ color: COLORS.accentText, fontSize: 9, fontWeight: '900' }}>
                  {userTier === 'pro' ? '★ PRO MEMBER' : 'FREE USER'}
                </Text>
              </View>
            </View>
          </View>
          <Pressable
            onPress={onOpenWallet}
            accessibilityRole="button"
            style={{ backgroundColor: COLORS.forestDeep, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 9 }}
          >
            <Text style={{ color: COLORS.white, fontSize: 11, fontWeight: '900' }}>+ Add Money</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 11 }}>
          {[99, 299, 499].map((amt) => (
            <Pressable
              key={amt}
              onPress={() => triggerQuickTopUp(amt)}
              accessibilityRole="button"
              style={{ backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}
            >
              <Text style={{ color: COLORS.forestDeep, fontSize: 11, fontWeight: '800' }}>+ ₹{amt}</Text>
            </Pressable>
          ))}
          <Pressable
            onPress={onOpenWallet}
            accessibilityRole="button"
            style={{ backgroundColor: COLORS.accentLight, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, marginLeft: 'auto' }}
          >
            <Text style={{ color: COLORS.accentText, fontSize: 10, fontWeight: '900' }}>
              {userTier === 'pro' ? 'Manage Pro' : 'Go Pro ₹199/mo →'}
            </Text>
          </Pressable>
        </View>

        {topUpToast ? (
          <Text style={{ color: COLORS.green, fontSize: 10, fontWeight: '800', marginTop: 8 }}>
            {topUpToast}
          </Text>
        ) : (
          <Text style={{ color: COLORS.muted, fontSize: 9, marginTop: 8 }}>
            Free users get daily mandi prices. Top-up or upgrade to Pro for 30-day forecasts &amp; alerts (UI Preview).
          </Text>
        )}
      </View>

      {/* 5. Direct Ask KRUSHIK AI Bar on Home */}
      <View style={{ backgroundColor: COLORS.surface, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginBottom: 14 }}>
        <Text style={styles.terraEyebrowLight}>INSTANT FARMER ASSISTANT</Text>
        <Pressable
          onPress={() => navigate('Assistant')}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, marginTop: 6 }}
        >
          <Feather name="message-circle" size={16} color={COLORS.green} />
          <Text style={{ color: COLORS.muted, fontSize: 12, flex: 1 }}>
            Ask: &quot;Rashi price today?&quot; or &quot;Should I sell?&quot;
          </Text>
          <Text style={{ color: COLORS.green, fontSize: 11, fontWeight: '900' }}>Ask ↗</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {['Rashi price today?', 'Sell or hold?', 'Nearest mandi?', 'Weather & harvest'].map((q) => (
            <Pressable
              key={q}
              onPress={() => navigate('Assistant')}
              accessibilityRole="button"
              style={{ backgroundColor: COLORS.greenLight, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 }}
            >
              <Text style={{ color: COLORS.green, fontSize: 10, fontWeight: '800' }}>{q}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* 6. Best Price Near You & Sell/Hold Signal */}
      {loading && records.length === 0 ? (
        <View style={styles.terraLoadingCard}>
          <ActivityIndicator color={COLORS.green} />
          <Text style={styles.terraLoadingText}>Loading best mandi price...</Text>
        </View>
      ) : error && records.length === 0 ? (
        <EmptyState symbol="!" title="Market data unavailable" description={error} />
      ) : bestRecord ? (
        <View style={{ marginBottom: 14 }}>
          <Pressable
            onPress={() => navigate('Mandis')}
            accessibilityRole="button"
            style={[styles.priceCard, { marginHorizontal: 0, marginBottom: 10 }]}
          >
            <View style={styles.priceCardTop}>
              <View style={styles.remainingInline01}>
                <Text style={styles.priceValueLabel}>BEST PRICE NEAR YOU</Text>
                <Text style={[styles.priceCommodity, { marginTop: 4 }]}>
                  {bestRecord.commodity}{bestRecord.variety ? ` · ${bestRecord.variety}` : ''}
                </Text>
                <Text style={styles.priceMarket}>{bestRecord.market}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.priceValue, { fontSize: 23, marginTop: 0 }]}>
                  {formatPrice(bestRecord.modalPrice)}
                </Text>
                <TrendBadge trend={trendMap[bestRecord.id]} compact />
              </View>
            </View>
            <Text style={[styles.priceSource, { marginTop: 8 }]}>
              Updated {formatPriceDate(bestRecord.priceDate)} · Tap to compare all mandis →
            </Text>
          </Pressable>

          <Pressable
            onPress={() => navigate('Trends')}
            accessibilityRole="button"
            style={{ backgroundColor: COLORS.accentLight, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ color: COLORS.accentText, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 }}>
                SELL OR HOLD SIGNAL
              </Text>
              <Text style={{ color: COLORS.text, fontSize: 13, fontWeight: '800', marginTop: 3 }}>
                Compare old date vs today &amp; future forecast
              </Text>
            </View>
            <Text style={{ color: COLORS.accentText, fontSize: 16, fontWeight: '900' }}>↗</Text>
          </Pressable>
        </View>
      ) : null}

      {/* 7. Live Watchlist Preview */}
      <View style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={styles.terraSectionTitle}>My Watchlist</Text>
          <Pressable onPress={() => navigate('Watchlist')} accessibilityRole="button">
            <Text style={{ color: COLORS.green, fontSize: 11, fontWeight: '800' }}>See all →</Text>
          </Pressable>
        </View>
        {watchlist.length === 0 ? (
          <Pressable
            onPress={() => navigate('Mandis')}
            accessibilityRole="button"
            style={{ backgroundColor: COLORS.surface, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14 }}
          >
            <Text style={{ color: COLORS.muted, fontSize: 12 }}>
              No saved crops yet. Tap ＋ Save on any mandi to track its price here.
            </Text>
          </Pressable>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {watchlist.slice(0, 5).map((item) => {
                const latest = records.find((r) =>
                  item.recordId ? r.id === item.recordId : r.commodity === item.commodity && r.market === item.market,
                );
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => navigate('Watchlist')}
                    accessibilityRole="button"
                    style={{ width: 175, backgroundColor: COLORS.surface, borderRadius: 15, borderWidth: 1, borderColor: COLORS.border, padding: 12 }}
                  >
                    <Text style={{ color: COLORS.text, fontSize: 13, fontWeight: '900' }} numberOfLines={1}>
                      {item.commodity}{item.variety ? ` · ${item.variety}` : ''}
                    </Text>
                    <Text style={{ color: COLORS.green, fontSize: 11, fontWeight: '700', marginTop: 2 }} numberOfLines={1}>
                      {item.market}
                    </Text>
                    <Text style={{ color: COLORS.text, fontSize: 18, fontWeight: '900', marginTop: 8 }}>
                      {latest ? formatPrice(latest.modalPrice) : '—'}
                    </Text>
                    {latest ? <TrendBadge trend={trendMap[latest.id]} compact /> : null}
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        )}
      </View>

      {/* 7b. Browse by Category (Cash Crop, Food Crop, Animal Husbandry) */}
      <View style={{ marginBottom: GOLDEN_SPACING.md }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: GOLDEN_SPACING.xs }}>
          <Text style={styles.terraSectionTitle}>Categories</Text>
          <Pressable onPress={() => onOpenCategory('all')} accessibilityRole="button">
            <Text style={{ color: COLORS.green, fontSize: 12, fontWeight: '800' }}>View all →</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: GOLDEN_SPACING.xs }}>
          {COMMODITY_CATEGORIES.filter((c) => c.key !== 'all').map((cat) => {
            const count = records.filter(
              (r) => classifyCommodityCategory(r.commodity, r.category) === cat.key,
            ).length;
            return (
              <Pressable
                key={cat.key}
                onPress={() => onOpenCategory(cat.key)}
                accessibilityRole="button"
                accessibilityLabel={`Browse ${cat.label}`}
                style={{
                  flex: 1,
                  minWidth: 0,
                  backgroundColor: COLORS.surface,
                  borderRadius: GOLDEN_SPACING.sm + 3,
                  borderWidth: 1,
                  borderColor: COLORS.border,
                  padding: GOLDEN_SPACING.sm,
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: COLORS.accentLight, alignItems: 'center', justifyContent: 'center', marginBottom: GOLDEN_SPACING.xs }}>
                  <Feather name={cat.icon} size={16} color={COLORS.accentText} />
                </View>
                <Text style={{ color: COLORS.forestDeep, fontSize: 12, fontWeight: '900' }} numberOfLines={2}>
                  {cat.label}
                </Text>
                <Text style={{ color: COLORS.muted, fontSize: 11, fontWeight: '700', marginTop: 4 }}>
                  {count} {count === 1 ? 'rate' : 'rates'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 8. Clean 2x2 Quick Actions */}
      <View style={styles.terraExploreHeader}>
        <Text style={styles.terraSectionTitle}>Quick Actions</Text>
      </View>
      <View style={[styles.terraShortcutGrid, isCompactScreen && styles.terraShortcutGridCompact]}>
        {shortcuts.map((item) => (
          <Pressable
            key={item.tab}
            accessibilityRole="button"
            onPress={() => navigate(item.tab)}
            style={[styles.terraShortcut, { minHeight: 112 }, isCompactScreen && styles.terraShortcutCompact]}
          >
            <Text style={styles.terraShortcutSymbol}>{item.symbol}</Text>
            <Text style={[styles.terraShortcutTitle, { marginTop: 8 }]}>{item.title}</Text>
            <Text style={styles.terraShortcutDetail}>{item.detail}</Text>
          </Pressable>
        ))}
      </View>

      {/* 9. Trust Strip */}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
        {[
          { icon: 'shield', label: 'Verified APMC' },
          { icon: 'mic', label: 'Local AI' },
          { icon: 'wifi-off', label: 'Offline Ready' },
        ].map((badge) => (
          <View
            key={badge.label}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: COLORS.greenLight, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 6 }}
          >
            <Feather name={badge.icon as 'shield' | 'mic' | 'wifi-off'} size={12} color={COLORS.green} />
            <Text style={{ color: COLORS.forestDeep, fontSize: 10, fontWeight: '800' }}>{badge.label}</Text>
          </View>
        ))}
      </View>

      {error && records.length > 0 ? (
        <Text style={styles.inlineError}>{error}</Text>
      ) : null}

      {/* Compact collapsible data info */}
      <Pressable
        onPress={() => setShowDataNote((v) => !v)}
        accessibilityRole="button"
        style={{ alignSelf: 'center', paddingVertical: 6 }}
      >
        <Text style={{ color: COLORS.muted, fontSize: 10, fontWeight: '700' }}>
          ⓘ About market data {showDataNote ? '▲' : '▼'}
        </Text>
      </Pressable>
      {showDataNote ? (
        <View style={styles.terraNotice}>
          <Text style={styles.terraNoticeText}>
            KRUSHIK AI displays source-reported observations with verification status and dates. They are not guaranteed live quotes or transaction prices.
          </Text>
        </View>
      ) : null}
    </>
  );
}

function WatchlistScreen({
  records,
  trendMap,
  items,
  ready,
  onRemove,
}: {
  records: PriceRecord[];
  trendMap: Record<string, PriceTrendInfo>;
  items: WatchlistItem[];
  ready: boolean;
  onRemove: (key: string) => void;
}) {
  return (
    <>
      <View style={styles.watchlistCompactHeader}>
        <View style={styles.watchlistCompactHeading}>
          <Text style={styles.watchlistCompactEyebrow}>YOUR MARKET TRACKER</Text>
          <Text style={styles.watchlistCompactTitle}>My Watchlist</Text>
          <Text style={styles.watchlistCompactSubtitle}>
            Your saved commodities and mandi prices, together in one place.
          </Text>
        </View>
        <View style={styles.watchlistCompactCount}>
          <Text style={styles.watchlistCompactCountNumber}>{items.length}</Text>
          <Text style={styles.watchlistCompactCountLabel}>SAVED</Text>
        </View>
      </View>

      {!ready ? (
        <View style={styles.watchlistCompactEmpty}>
          <Text style={styles.watchlistCompactEmptyTitle}>Restoring watchlist</Text>
          <Text style={styles.watchlistCompactEmptyText}>
            Your saved observations are being loaded from this device.
          </Text>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.watchlistCompactEmpty}>
          <Text style={styles.watchlistCompactHeart}>♡</Text>
          <Text style={styles.watchlistCompactEmptyTitle}>
            Your watchlist is empty
          </Text>
          <Text style={styles.watchlistCompactEmptyText}>
            Save a commodity observation from Mandis to keep it close.
          </Text>
        </View>
      ) : (
        <View style={styles.watchlistCompactList}>
          <View style={styles.watchlistCompactListHeader}>
            <Text style={styles.watchlistCompactListTitle}>Saved observations</Text>
            <Text style={styles.watchlistCompactListCount}>
              {items.length} {items.length === 1 ? 'ITEM' : 'ITEMS'}
            </Text>
          </View>

          {items.map((item) => {
            const latest = records.find((record) => {
              if (record.verificationStatus !== 'verified') return false;

              if (item.recordId) {
                return record.id === item.recordId;
              }

              return (
                record.commodity.trim().toLowerCase() === item.commodity.trim().toLowerCase() &&
                record.market.trim().toLowerCase() === item.market.trim().toLowerCase() &&
                (record.variety || null) === (item.variety || null) &&
                (record.grade || null) === (item.grade || null) &&
                (record.source || '') === (item.source || '') &&
                record.priceDate === item.priceDate
              );
            });

            const priceAvailable =
              latest?.modalPrice != null &&
              Number.isFinite(latest.modalPrice);

            return (
              <View key={item.key} style={styles.watchlistCompactCard}>
                <View style={styles.watchlistCompactMain}>
                  <View style={styles.watchlistCompactNameBlock}>
                    <Text style={styles.watchlistCompactCommodity}>
                      {item.commodity}
                    </Text>
                    <Text style={styles.watchlistCompactMarket}>
                      {item.market}
                    </Text>
                    {(item.variety || item.grade) ? (
                      <Text style={styles.watchlistCompactDetails}>
                        {[item.variety, item.grade].filter(Boolean).join(' · ')}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.watchlistCompactPriceBlock}>
                    <Text style={styles.watchlistCompactPriceLabel}>
                      LATEST VERIFIED
                    </Text>
                    <Text style={priceAvailable
                      ? styles.watchlistCompactPrice
                      : styles.watchlistCompactUnavailable}>
                      {priceAvailable
                        ? `₹${latest!.modalPrice!.toLocaleString('en-IN')}`
                        : 'Unavailable'}
                    </Text>
                    {latest ? <TrendBadge trend={trendMap[latest.id]} compact /> : null}
                    {latest?.priceUnit ? (
                      <Text style={styles.watchlistCompactUnit}>
                        {latest.priceUnit}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.watchlistCompactFooter}>
                  <Text style={styles.watchlistCompactDate}>
                    {latest?.priceDate
                      ? formatPriceDate(latest.priceDate)
                      : item.priceDate
                        ? `Saved: ${formatPriceDate(item.priceDate)}`
                        : 'Date unavailable'}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.commodity} at ${item.market} from Watchlist`}
                    onPress={() => onRemove(item.key)}
                    style={styles.watchlistCompactRemove}
                  >
                    <Text style={styles.watchlistCompactRemoveText}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.watchlistCompactDisclosure}>
        <Text style={styles.watchlistCompactDisclosureText}>
          Prices are source-reported observations, not guaranteed live quotes.
          Only verified observations are displayed. A price may be unavailable
          when its exact saved record is outside the currently loaded results.
          Watchlist data is stored locally on this device.
        </Text>
      </View>
    </>
  );
}

function TrendsScreen({ records }: { records: PriceRecord[] }) {
  const [market, setMarket] = useState('');
  const [commodity, setCommodity] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CommodityCategoryFilter>('all');
  const [selectedState, setSelectedState] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [selectedTaluk, setSelectedTaluk] = useState('');
  const [pincodeSearch, setPincodeSearch] = useState('');
  const [datePreset, setDatePreset] = useState<'all' | '7d' | '30d' | '90d'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [trend, setTrend] = useState<TrendResponse | null>(null);
  const [selectedTrendPoint, setSelectedTrendPoint] = useState<TrendPoint | null>(null);
  const [loadingTrend, setLoadingTrend] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [commoditySearch, setCommoditySearch] = useState('');
  const [marketSearch, setMarketSearch] = useState('');
  const [showCommodityOptions, setShowCommodityOptions] = useState(false);
  const [showMarketOptions, setShowMarketOptions] = useState(false);
  const [monthlyForecast, setMonthlyForecast] = useState<MonthlyForecastResponse | null>(null);
  const [loadingForecast, setLoadingForecast] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(null);

  const [agmarknetHistory, setAgmarknetHistory] = useState<AgmarknetDailyHistoryRecord[]>([]);
  const [selectedAgmarknetVariety, setSelectedAgmarknetVariety] = useState('');
  const [selectedAgmarknetOldDate, setSelectedAgmarknetOldDate] = useState('');
  const [loadingAgmarknetHistory, setLoadingAgmarknetHistory] = useState(false);
  const [agmarknetHistoryError, setAgmarknetHistoryError] = useState<string | null>(null);

  const [mamcosHistory, setMamcosHistory] = useState<MamcosHistoryRecord[]>([]);
  const [selectedMamcosBranch, setSelectedMamcosBranch] = useState('');
  const [selectedMamcosVariety, setSelectedMamcosVariety] = useState('');
  const [loadingMamcosHistory, setLoadingMamcosHistory] = useState(false);
  const [mamcosHistoryError, setMamcosHistoryError] = useState<string | null>(null);
  const [trendPanelTab, setTrendPanelTab] = useState<'overview' | 'history' | 'agmarknet' | 'mamcos' | 'forecast'>('overview');
  const [trendPointsPage, setTrendPointsPage] = useState(1);
  const [agmarknetPage, setAgmarknetPage] = useState(1);
  const [mamcosPage, setMamcosPage] = useState(1);
  const TRENDS_PAGE_SIZE = 5;

  useEffect(() => {
    setTrendPointsPage(1);
  }, [trend?.points.length, commodity, market]);

  useEffect(() => {
    setAgmarknetPage(1);
  }, [selectedAgmarknetVariety, agmarknetHistory.length]);

  useEffect(() => {
    setMamcosPage(1);
  }, [selectedMamcosBranch, selectedMamcosVariety, mamcosHistory.length]);

  const loadMonthlyForecast = async () => {
    setLoadingForecast(true);
    setForecastError(null);

    try {
      const response = await fetch(
        `${API_BASE_URL}/market-intelligence/forecasts/monthly`
      );

      if (!response.ok) {
        throw new Error(`Forecast API returned HTTP ${response.status}.`);
      }

      const body: MonthlyForecastResponse = await response.json();

      if (
        body?.success !== true ||
        !Array.isArray(body.forecasts) ||
        typeof body.targetMonth !== 'string'
      ) {
        throw new Error('The monthly forecast API returned an unexpected response.');
      }

      setMonthlyForecast(body);
    } catch (err) {
      setForecastError(
        err instanceof Error ? err.message : 'Unable to load monthly forecasts.'
      );
      setMonthlyForecast(null);
    } finally {
      setLoadingForecast(false);
    }
  };

  const [locationMandis, setLocationMandis] = useState<
    { state: string; district: string; market: string; pincode: string | null }[]
  >([]);
  const [locationCommodities, setLocationCommodities] = useState<string[]>([]);

  useEffect(() => {
    void loadMonthlyForecast();
    fetch(`${API_BASE_URL}/market-intelligence/locations`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body: any) => {
        if (body?.success === true && Array.isArray(body.mandis)) {
          setLocationMandis(body.mandis);
        }
        if (body?.success === true && Array.isArray(body.commodities)) {
          setLocationCommodities(body.commodities);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (records.length > 0) {
      setMarket((current) => current || records[0].market);
      setCommodity((current) => current || records[0].commodity);
      setMarketSearch((current) => current || records[0].market);
      setCommoditySearch((current) => current || records[0].commodity);
    }
  }, [records]);

  const allLocationRows = useMemo(() => {
    const fromRecords = records.map((r) => ({
      state: (r.state || '').trim(),
      district: (r.district || '').trim(),
      market: (r.taluk || r.market || '').trim(),
      pincode: r.pincode ?? null,
    }));
    return [...locationMandis, ...fromRecords];
  }, [locationMandis, records]);

  const stateOptions = useMemo(
    () => Array.from(new Set(allLocationRows.map((r) => r.state).filter(Boolean))).sort(),
    [allLocationRows],
  );
  const districtOptions = useMemo(() => {
    const scoped = selectedState
      ? allLocationRows.filter((r) => r.state === selectedState)
      : allLocationRows;
    return Array.from(new Set(scoped.map((r) => r.district).filter(Boolean))).sort();
  }, [allLocationRows, selectedState]);
  const talukOptions = useMemo(() => {
    const scoped = allLocationRows.filter((r) => {
      if (selectedState && r.state !== selectedState) return false;
      if (selectedDistrict && r.district !== selectedDistrict) return false;
      return true;
    });
    return Array.from(new Set(scoped.map((r) => r.market).filter(Boolean))).sort();
  }, [allLocationRows, selectedState, selectedDistrict]);

  const locationFilteredMandis = useMemo(() => {
    const pin = pincodeSearch.trim();
    return allLocationRows.filter((r) => {
      if (selectedState && r.state !== selectedState) return false;
      if (selectedDistrict && r.district !== selectedDistrict) return false;
      if (selectedTaluk && r.market !== selectedTaluk) return false;
      if (pin && !(r.pincode || '').includes(pin)) return false;
      return true;
    });
  }, [allLocationRows, selectedState, selectedDistrict, selectedTaluk, pincodeSearch]);

  const markets = Array.from(new Set(locationFilteredMandis.map((r) => r.market).filter(Boolean))).sort();
  const allCommodities = Array.from(
    new Set([...locationCommodities, ...records.map((r) => r.commodity)].filter(Boolean)),
  ).sort();
  const commodities = selectedCategory === 'all'
    ? allCommodities
    : allCommodities.filter((name) => classifyCommodityCategory(name) === selectedCategory);

  const effectiveFromDate = useMemo(() => {
    if (fromDate.trim()) return fromDate.trim();
    if (datePreset === 'all') return '';
    const days = datePreset === '7d' ? 7 : datePreset === '30d' ? 30 : 90;
    const d = new Date();
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, [fromDate, datePreset]);

  const loadTrend = async () => {
    const targetMarket = market.trim() || selectedTaluk.trim();
    const hasLocationOrDate =
      Boolean(targetMarket || selectedState || selectedDistrict || pincodeSearch.trim() || effectiveFromDate || toDate.trim());
    if (!commodity.trim() || !hasLocationOrDate) {
      setTrendError('Select a commodity and at least a market, location (state/district/taluk/pincode), or date range.');
      return;
    }

    setLoadingTrend(true);
    setTrendError(null);
    setTrend(null);
    setSelectedTrendPoint(null);

    try {
      const params = new URLSearchParams({
        days: '3650',
        period: 'day',
        commodity: commodity.trim(),
      });
      if (targetMarket) params.set('market', targetMarket);
      if (selectedState) params.set('state', selectedState);
      if (selectedDistrict) params.set('district', selectedDistrict);
      if (pincodeSearch.trim()) params.set('pincode', pincodeSearch.trim());
      if (effectiveFromDate) params.set('fromDate', effectiveFromDate);
      if (toDate.trim()) params.set('toDate', toDate.trim());
      const url = `${API_BASE_URL}/market-intelligence/trends?${params.toString()}`;

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Trends API returned HTTP ${response.status}.`);
      }

      const body: TrendResponse = await response.json();
      if (body?.success !== true || !Array.isArray(body.points)) {
        throw new Error('The trends API returned an unexpected response.');
      }

      const verifiedPoints = body.points.filter(
        (point) =>
          point.verifiedCount > 0 &&
          point.averageModalPrice !== null &&
          Number.isFinite(point.averageModalPrice)
      );

      setTrend({
        ...body,
        points: verifiedPoints,
      });
      setSelectedTrendPoint(verifiedPoints[verifiedPoints.length - 1] ?? null);
    } catch (err) {
      setTrendError(
        err instanceof Error ? err.message : 'Unable to load historical trends.'
      );
    } finally {
      setLoadingTrend(false);
    }
  };

  const loadAgmarknetHistory = async () => {
    setLoadingAgmarknetHistory(true);
    setAgmarknetHistoryError(null);

    try {
      const response = await fetch(
        `${API_BASE_URL}/market-intelligence/agmarknet/daily-history`
      );

      if (!response.ok) {
        throw new Error(`AGMARKNET history API returned HTTP ${response.status}.`);
      }

      const body: any = await response.json();
      const candidates = Array.isArray(body?.records)
        ? body.records
        : Array.isArray(body?.data?.records)
          ? body.data.records
          : [];

      if (body?.success !== true || !Array.isArray(candidates)) {
        throw new Error('The AGMARKNET history API returned an unexpected response.');
      }

      const validRecords = candidates.filter((item: any) =>
        item &&
        typeof item.observationDate === 'string' &&
        typeof item.market === 'string' &&
        typeof item.commodity === 'string' &&
        typeof item.variety === 'string' &&
        typeof item.unit === 'string' &&
        typeof item.source === 'string' &&
        (item.priceStatus === 'reported' || item.priceStatus === 'not_reported') &&
        (item.price === null || (
          typeof item.price === 'number' &&
          Number.isFinite(item.price) &&
          item.price > 0
        ))
      ) as AgmarknetDailyHistoryRecord[];

      setAgmarknetHistory(validRecords);
      setSelectedAgmarknetVariety((current) =>
        validRecords.some((item) => item.variety === current)
          ? current
          : (validRecords[0]?.variety ?? '')
      );

      if (validRecords.length === 0) {
        setAgmarknetHistoryError('No valid AGMARKNET daily observations are currently available.');
      }
    } catch (err) {
      setAgmarknetHistoryError(
        err instanceof Error ? err.message : 'Unable to load AGMARKNET daily history.'
      );
      setAgmarknetHistory([]);
      setSelectedAgmarknetVariety('');
    } finally {
      setLoadingAgmarknetHistory(false);
    }
  };

  const loadMamcosHistory = async () => {
    setLoadingMamcosHistory(true);
    setMamcosHistoryError(null);

    try {
      const response = await fetch(
        `${API_BASE_URL}/market-intelligence/mamcos/daily-history`
      );

      if (!response.ok) {
        throw new Error(`MAMCOS history API returned HTTP ${response.status}.`);
      }

      const body: any = await response.json();
      const candidates = Array.isArray(body?.records)
        ? body.records
        : Array.isArray(body?.data?.records)
          ? body.data.records
          : [];

      if (body?.success !== true || !Array.isArray(candidates)) {
        throw new Error('The MAMCOS history API returned an unexpected response.');
      }

      const validRecords = candidates.filter((item: any) =>
        item &&
        typeof item.observationDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.observationDate) &&
        typeof item.branch === 'string' &&
        item.branch.trim().length > 0 &&
        typeof item.variety === 'string' &&
        item.variety.trim().length > 0 &&
        item.unit === 'Rs./Quintal' &&
        typeof item.minimumPrice === 'number' &&
        Number.isFinite(item.minimumPrice) &&
        item.minimumPrice > 0 &&
        typeof item.maximumPrice === 'number' &&
        Number.isFinite(item.maximumPrice) &&
        item.maximumPrice >= item.minimumPrice &&
        (item.averagePrice === null ||
          (typeof item.averagePrice === 'number' &&
           Number.isFinite(item.averagePrice) &&
           item.averagePrice > 0))
      ) as MamcosHistoryRecord[];

      setMamcosHistory(validRecords);

      const branches = Array.from(new Set(validRecords.map((item) => item.branch))).sort();
      const preferredBranch = branches.includes('SHIVAMOGGA')
        ? 'SHIVAMOGGA'
        : (branches[0] ?? '');

      setSelectedMamcosBranch((current) =>
        branches.includes(current) ? current : preferredBranch
      );

      const preferredRecords = validRecords.filter((item) => item.branch === preferredBranch);
      const preferredVariety = Array.from(
        new Set(preferredRecords.map((item) => item.variety))
      ).sort()[0] ?? '';

      setSelectedMamcosVariety((current) =>
        preferredRecords.some((item) => item.variety === current)
          ? current
          : preferredVariety
      );

      if (validRecords.length === 0) {
        setMamcosHistoryError('No valid MAMCOS branch-rate observations are currently available.');
      }
    } catch (err) {
      setMamcosHistoryError(
        err instanceof Error ? err.message : 'Unable to load MAMCOS daily history.'
      );
      setMamcosHistory([]);
      setSelectedMamcosBranch('');
      setSelectedMamcosVariety('');
    } finally {
      setLoadingMamcosHistory(false);
    }
  };

  const maxPrice = Math.max(
    0,
    ...(trend?.points ?? []).map((point) => point.averageModalPrice ?? 0)
  );

  const agmarknetVarieties = Array.from(
    new Set(agmarknetHistory.map((item) => item.variety))
  ).sort();

  const selectedAgmarknetRecords = agmarknetHistory
    .filter((item) => item.variety === selectedAgmarknetVariety)
    .sort((a, b) => b.observationDate.localeCompare(a.observationDate));

  const mamcosBranches = Array.from(
    new Set(mamcosHistory.map((item) => item.branch))
  ).sort();

  const mamcosVarieties = Array.from(
    new Set(
      mamcosHistory
        .filter((item) => item.branch === selectedMamcosBranch)
        .map((item) => item.variety)
    )
  ).sort();

  const selectedMamcosRecords = mamcosHistory
    .filter((item) =>
      item.branch === selectedMamcosBranch &&
      item.variety === selectedMamcosVariety
    )
    .sort((a, b) => b.observationDate.localeCompare(a.observationDate));

  return (
    <>
      <SectionTitle
        title="Price trends"
        subtitle="Switch panels below to inspect one focused dataset at a time"
      />

      <View style={styles.trendsTabShell}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.trendsTabScroll}
        >
          {([
            { id: 'overview', label: 'Overview', count: null },
            { id: 'history', label: 'History', count: trend?.points.length ?? null },
            { id: 'agmarknet', label: 'AGMARKNET', count: selectedAgmarknetRecords.length || null },
            { id: 'mamcos', label: 'MAMCOS', count: selectedMamcosRecords.length || null },
            { id: 'forecast', label: 'Forecast', count: monthlyForecast ? 1 : null },
          ] as const).map((tab) => {
            const active = trendPanelTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setTrendPanelTab(tab.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.trendsTabPill, active && styles.trendsTabPillActive]}
              >
                <Text style={[styles.trendsTabPillText, active && styles.trendsTabPillTextActive]}>
                  {tab.label}
                </Text>
                {tab.count ? (
                  <View style={[styles.trendsTabCount, active && styles.trendsTabCountActive]}>
                    <Text style={[styles.trendsTabCountText, active && styles.trendsTabCountTextActive]}>
                      {tab.count}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {trendPanelTab === 'overview' ? (
        <>
          <AllMandiOverviewGraphUi />
          <CompareMandisUi />
          <ForecastDesignUi />
        </>
      ) : null}

      {trendPanelTab === 'history' ? (
        <>
      <View style={styles.contentCard}>
        <View style={styles.remainingInline04}>
          <View style={{ marginBottom: GOLDEN_SPACING.sm }}>
            <CategoryFilterBar
              selectedCategory={selectedCategory}
              onSelectCategory={(next) => {
                setSelectedCategory(next);
                if (next !== 'all' && commodity && classifyCommodityCategory(commodity) !== next) {
                  setCommodity('');
                  setCommoditySearch('');
                }
              }}
            />
          </View>
          <Text style={styles.filterLabel}>COMMODITY</Text>
          <TextInput
            value={commoditySearch}
            onChangeText={(value) => {
              setCommoditySearch(value);
              setCommodity('');
              setTrend(null);
        setSelectedTrendPoint(null);
              setShowCommodityOptions(true);
            }}
            onFocus={() => setShowCommodityOptions(true)}
            placeholder="Search commodities..."
            placeholderTextColor={COLORS.muted}
            style={styles.searchInput}
            accessibilityLabel="Search commodity"
          />
          {showCommodityOptions ? (
            <View style={styles.remainingInline05}>
              {commodities
                .filter((item) =>
                  item.toLowerCase().includes(commoditySearch.toLowerCase())
                )
                .slice(0, 6)
                .map((item) => (
                  <Pressable
                    key={item}
                    onPress={() => {
                      setCommodity(item);
                      setCommoditySearch(item);
                      setShowCommodityOptions(false);
                      setTrend(null);
        setSelectedTrendPoint(null);
                    }}
                    style={styles.remainingInline06}
                  >
                    <Text style={styles.remainingInline07}>{item}</Text>
                  </Pressable>
                ))}
              {commodities.filter((item) =>
                item.toLowerCase().includes(commoditySearch.toLowerCase())
              ).length === 0 ? (
                <Text style={styles.remainingInline08}>
                  No matching commodities
                </Text>
              ) : null}
            </View>
          ) : null}

          <Text style={[styles.filterLabel, { marginTop: 12 }]}>MANDI / MARKET</Text>
          <TextInput
            value={marketSearch}
            onChangeText={(value) => {
              setMarketSearch(value);
              setMarket('');
              setTrend(null);
        setSelectedTrendPoint(null);
              setShowMarketOptions(true);
            }}
            onFocus={() => setShowMarketOptions(true)}
            placeholder="Search markets..."
            placeholderTextColor={COLORS.muted}
            style={styles.searchInput}
            accessibilityLabel="Search market"
          />
          {showMarketOptions ? (
            <View style={styles.remainingInline09}>
              {markets
                .filter((item) =>
                  item.toLowerCase().includes(marketSearch.toLowerCase())
                )
                .slice(0, 6)
                .map((item) => (
                  <Pressable
                    key={item}
                    onPress={() => {
                      setMarket(item);
                      setMarketSearch(item);
                      setShowMarketOptions(false);
                      setTrend(null);
        setSelectedTrendPoint(null);
                    }}
                    style={styles.remainingInline10}
                  >
                    <Text style={styles.remainingInline11}>{item}</Text>
                  </Pressable>
                ))}
              {markets.filter((item) =>
                item.toLowerCase().includes(marketSearch.toLowerCase())
              ).length === 0 ? (
                <Text style={styles.remainingInline12}>
                  No matching markets
                </Text>
              ) : null}
            </View>
          ) : null}

          <Pressable
            onPress={() => setShowMoreFilters((v) => !v)}
            accessibilityRole="button"
            style={{ marginTop: 12, marginBottom: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <Text style={styles.filterLabel}>
              {showMoreFilters ? 'HIDE DATE & LOCATION FILTERS ▲' : 'DATE, STATE, DISTRICT, TALUK & PINCODE ▼'}
            </Text>
          </Pressable>

          {showMoreFilters ? (
            <View style={{ marginTop: 6 }}>
              <Text style={styles.filterLabel}>DATE RANGE</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {([
                  { key: 'all', label: 'All dates' },
                  { key: '7d', label: 'Last 7d' },
                  { key: '30d', label: 'Last 30d' },
                  { key: '90d', label: 'Last 90d' },
                ] as const).map((preset) => {
                  const active = datePreset === preset.key && !fromDate.trim() && !toDate.trim();
                  return (
                    <Pressable
                      key={preset.key}
                      onPress={() => {
                        setDatePreset(preset.key);
                        setFromDate('');
                        setToDate('');
                      }}
                      style={[
                        styles.agmarknetInline11,
                        { backgroundColor: active ? COLORS.green : COLORS.greenLight, borderColor: active ? COLORS.green : COLORS.border },
                      ]}
                    >
                      <Text style={[styles.agmarknetInline12, { color: active ? COLORS.white : COLORS.text }]}>
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.priceSource}>FROM (YYYY-MM-DD)</Text>
                  <TextInput
                    value={fromDate}
                    onChangeText={(v) => {
                      setFromDate(v);
                      setDatePreset('all');
                    }}
                    placeholder="2026-01-01"
                    placeholderTextColor={COLORS.muted}
                    style={styles.searchInput}
                    accessibilityLabel="From date"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.priceSource}>TO (YYYY-MM-DD)</Text>
                  <TextInput
                    value={toDate}
                    onChangeText={(v) => {
                      setToDate(v);
                      setDatePreset('all');
                    }}
                    placeholder="2026-12-31"
                    placeholderTextColor={COLORS.muted}
                    style={styles.searchInput}
                    accessibilityLabel="To date"
                  />
                </View>
              </View>

              <View style={{ marginTop: GOLDEN_SPACING.sm }}>
                <LocationFilterDropdowns
                  compact
                  states={stateOptions.map((value) => ({ value }))}
                  districts={districtOptions.map((value) => ({ value }))}
                  taluks={talukOptions.map((value) => ({ value }))}
                  selectedState={selectedState}
                  selectedDistrict={selectedDistrict}
                  selectedTaluk={selectedTaluk}
                  pincode={pincodeSearch}
                  onSelectState={(next) => {
                    setSelectedState(next);
                    setSelectedDistrict('');
                    setSelectedTaluk('');
                  }}
                  onSelectDistrict={(next) => {
                    setSelectedDistrict(next);
                    setSelectedTaluk('');
                  }}
                  onSelectTaluk={(next) => {
                    setSelectedTaluk(next);
                    if (next) {
                      setMarket(next);
                      setMarketSearch(next);
                    }
                  }}
                  onChangePincode={setPincodeSearch}
                  onClearAll={() => {
                    setSelectedState('');
                    setSelectedDistrict('');
                    setSelectedTaluk('');
                    setPincodeSearch('');
                  }}
                />
              </View>
            </View>
          ) : null}

          <Pressable
            style={styles.heroButton}
            onPress={loadTrend}
            disabled={loadingTrend}
            accessibilityRole="button"
          >
            <Text style={styles.heroButtonText}>
              {loadingTrend ? 'Loading history…' : 'Load historical data'}
            </Text>
          </Pressable>
        </View>
      </View>

      {loadingTrend ? (
        <View style={styles.loadingState}>
          <ActivityIndicator color={COLORS.green} />
          <Text style={styles.loadingText}>Fetching verified history…</Text>
        </View>
      ) : null}

      {trendError ? (
        <Text style={styles.inlineError}>{trendError}</Text>
      ) : null}

      {trend ? (
        <>
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>
              {trend.sufficientHistory ? 'Historical data available' : 'Limited historical data'}
            </Text>
            <Text style={styles.noticeText}>
              {trend.historyNotice ||
                'The available verified observations are shown below.'}
            </Text>
          </View>


            {trend.points.length > 0 ? (() => {
            const points = trend.points.filter(
              (point) =>
                point.verifiedCount > 0 &&
                point.averageModalPrice !== null &&
                Number.isFinite(point.averageModalPrice)
            );

            if (points.length === 0) return null;

            const allValues = points.flatMap((point) => [
              point.averageModalPrice ?? 0,
              point.minimumModalPrice ?? point.averageModalPrice ?? 0,
              point.maximumModalPrice ?? point.averageModalPrice ?? 0,
            ]).filter((value) => Number.isFinite(value));

            const rawMin = Math.min(...allValues);
            const rawMax = Math.max(...allValues);
            const spread = Math.max(rawMax - rawMin, rawMax * 0.08, 1);
            const axisMin = Math.max(0, rawMin - spread * 0.12);
            const axisMax = rawMax + spread * 0.12;
            const axisMid = (axisMin + axisMax) / 2;

            const plotTop = 25;
            const plotHeight = 145;
            const chartHeight = 235;
            const step = 88;
            const chartWidth = Math.max(320, 64 + (points.length - 1) * step + 40);
              const chartLayoutStyles = StyleSheet.create({
                axisColumn: { width: 57, height: chartHeight, justifyContent: 'flex-start' },
                plot: { width: chartWidth, height: chartHeight, position: 'relative' },
              });
            const xFor = (index: number) => 28 + index * step;
            const yFor = (value: number) =>
              plotTop + ((axisMax - value) / Math.max(axisMax - axisMin, 1)) * plotHeight;

            const selected =
              points.find((point) => point.periodStart === selectedTrendPoint?.periodStart) ??
              points[points.length - 1];

            const dateLabel = (date: string) =>
              new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
              });

            const axisLabel = (value: number) =>
              `₹${Math.round(value).toLocaleString('en-IN')}`;

            return (
              <View style={styles.contentCard}>
                <View style={styles.trendChartInline01}>
                  <View style={styles.trendChartInline02}>
                    <View style={styles.trendChartInline03}>
                      <Text style={styles.sectionHeading}>Historical price movement</Text>
                      <Text style={styles.mutedText}>
                        Verified daily modal-price averages
                      </Text>
                    </View>
                    <View style={styles.trendChartInline04}>
                      <Text style={styles.trendChartInline05}>
                        {points.length} DATES
                      </Text>
                    </View>
                  </View>

                  <View style={styles.trendChartInline06}>
                    <View style={styles.trendChartInline07}>
                      <View style={styles.trendChartInline08} />
                      <Text style={styles.trendChartInline09}>Average modal</Text>
                    </View>
                    <View style={styles.trendChartInline10}>
                      <View style={styles.trendChartInline11} />
                      <Text style={styles.trendChartInline12}>Min–max range</Text>
                    </View>
                  </View>

                  <View style={styles.trendChartInline13}>
                    <View style={chartLayoutStyles.axisColumn}>
                      {[axisMax, axisMid, axisMin].map((value, index) => {
                        const axisStyle = StyleSheet.create({
                          label: {
                            position: 'absolute',
                            top: index === 0 ? plotTop - 7 : index === 1 ? plotTop + plotHeight / 2 - 7 : plotTop + plotHeight - 7,
                            right: 5, width: 52, textAlign: 'right',
                            color: COLORS.muted, fontSize: 9, fontWeight: '600',
                          },
                        });
                        return <Text key={index} numberOfLines={1} style={axisStyle.label}>{axisLabel(value)}</Text>;
                      })}
                    </View>

                    <ScrollView horizontal showsHorizontalScrollIndicator>
                      <View style={chartLayoutStyles.plot}>
                        {[0, 0.5, 1].map((fraction, index) => {
                          const gridStyle = StyleSheet.create({
                            line: {
                              position: 'absolute', left: 0, right: 0,
                              top: plotTop + plotHeight * fraction,
                              height: 1, backgroundColor: COLORS.border, opacity: 0.8,
                            },
                          });
                          return <View key={index} style={gridStyle.line} />;
                        })}

                        {points.map((point, index) => {
                          const average = point.averageModalPrice ?? 0;
                          const min = point.minimumModalPrice ?? average;
                          const max = point.maximumModalPrice ?? average;
                          const x = xFor(index);
                          const top = yFor(max);
                          const bottom = yFor(min);

                          const rangeStyle = StyleSheet.create({
                            bar: {
                              position: 'absolute', left: x - 3, top, width: 6,
                              height: Math.max(5, bottom - top),
                              backgroundColor: COLORS.greenLight, borderRadius: 5, zIndex: 1,
                            },
                          });
                          return (
                            <View key={`range-${point.periodStart}`} pointerEvents="none" style={rangeStyle.bar} />
                          );
                        })}

                        {points.slice(0, -1).map((point, index) => {
                          const next = points[index + 1];
                          const x1 = xFor(index);
                          const x2 = xFor(index + 1);
                          const y1 = yFor(point.averageModalPrice ?? 0);
                          const y2 = yFor(next.averageModalPrice ?? 0);
                          const dx = x2 - x1;
                          const dy = y2 - y1;
                          const length = Math.sqrt(dx * dx + dy * dy);
                          const angle = Math.atan2(dy, dx) * 180 / Math.PI;

                          const lineStyle = StyleSheet.create({
                            segment: {
                              position: 'absolute',
                              left: (x1 + x2) / 2 - length / 2,
                              top: (y1 + y2) / 2 - 1.5,
                              width: length, height: 3, borderRadius: 3,
                              backgroundColor: COLORS.green,
                              transform: [{ rotate: `${angle}deg` }], zIndex: 2,
                            },
                          });
                          return (
                            <View key={`line-${point.periodStart}`} pointerEvents="none" style={lineStyle.segment} />
                          );
                        })}

                        {points.map((point, index) => {
                          const x = xFor(index);
                          const y = yFor(point.averageModalPrice ?? 0);
                          const isSelected = selected.periodStart === point.periodStart;
                          const pointStyles = StyleSheet.create({
                            hitArea: {
                              position: 'absolute', left: x - 12, top: y - 12,
                              width: 24, height: 24, borderRadius: 12,
                              backgroundColor: isSelected ? COLORS.green : COLORS.surface,
                              borderWidth: isSelected ? 4 : 3, borderColor: COLORS.green,
                              alignItems: 'center', justifyContent: 'center', zIndex: 4,
                            },
                            inner: {
                              width: 5, height: 5, borderRadius: 3,
                              backgroundColor: isSelected ? COLORS.surface : COLORS.green,
                            },
                            date: {
                              position: 'absolute', left: x - 31, top: 190,
                              width: 62, alignItems: 'center', paddingVertical: 4,
                            },
                            dateText: {
                              color: isSelected ? COLORS.green : COLORS.text,
                              fontSize: 10, fontWeight: isSelected ? '800' : '600',
                            },
                          });

                          return (
                            <React.Fragment key={`point-${point.periodStart}`}>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Inspect ${formatPriceDate(point.periodStart)}, average ${formatPrice(point.averageModalPrice)}`}
                                onPress={() => setSelectedTrendPoint(point)}
                                style={pointStyles.hitArea}
                              >
                                <View style={pointStyles.inner} />
                              </Pressable>

                              <Pressable
                                onPress={() => setSelectedTrendPoint(point)}
                                accessibilityRole="button"
                                style={pointStyles.date}
                              >
                                <Text style={pointStyles.dateText}>
                                  {dateLabel(point.periodStart)}
                                </Text>
                              </Pressable>
                            </React.Fragment>
                          );
                        })}
                      </View>
                    </ScrollView>
                  </View>

                  <Text style={styles.trendChartInline24}>
                    Tap a chart point or date to inspect its historical observation
                  </Text>

                  <View style={styles.trendChartInline25}>
                    <View style={styles.trendChartInline26}>
                      <Text style={styles.trendChartInline27}>
                        SELECTED DATA POINT
                      </Text>
                      <Text style={styles.trendChartInline28}>
                        {formatPriceDate(selected.periodStart)}
                      </Text>
                    </View>

                    <Text style={styles.trendChartInline29}>
                      {formatPrice(selected.averageModalPrice)}
                    </Text>
                    <Text style={styles.trendChartInline30}>
                      Average modal price · source-reported
                    </Text>

                    <View style={styles.trendChartInline31}>
                      {[
                        { label: 'MINIMUM', value: formatPrice(selected.minimumModalPrice) },
                        { label: 'MAXIMUM', value: formatPrice(selected.maximumModalPrice) },
                      ].map((item) => (
                        <View key={item.label} style={styles.trendChartInline32}>
                          <Text style={styles.trendChartInline33}>
                            {item.label}
                          </Text>
                          <Text style={styles.trendChartInline34}>
                            {item.value}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>

                  <Text style={styles.trendChartInline38}>
                    The line represents daily average modal prices. The vertical range represents the reported minimum and maximum. These are historical observations, not forecasts. Source-reported units are not inferred.
                  </Text>
                </View>
              </View>
            );
          })() : null}
<View style={styles.contentCard}>
            <View style={styles.trendChartInline39}>
              <Text style={styles.sectionHeading}>Historical observations</Text>
              <Text style={styles.sectionSubtitle}>
                {trend.verifiedObservations} verified observations across {trend.periodCount} dates
              </Text>
              {trend.points.length === 0 ? (
                <EmptyState
                  symbol="↗"
                  title="No verified history found"
                  description="Try another commodity or market. No unverified prices are displayed."
                />
              ) : (
                <>
                  {(() => {
                    const totalPages = Math.max(1, Math.ceil(trend.points.length / TRENDS_PAGE_SIZE));
                    const safePage = Math.min(trendPointsPage, totalPages);
                    const newestFirst = [...trend.points]
                      .map((point, origIndex) => ({ point, origIndex }))
                      .reverse();
                    const pageSlice = newestFirst.slice(
                      (safePage - 1) * TRENDS_PAGE_SIZE,
                      safePage * TRENDS_PAGE_SIZE,
                    );
                    return (
                      <>
                        {pageSlice.map(({ point, origIndex }) => {
                          const prevPoint = origIndex > 0 ? trend.points[origIndex - 1] : null;
                          const pointTrend = prevPoint
                            ? computePointTrend(
                                point.averageModalPrice,
                                prevPoint.averageModalPrice,
                                prevPoint.periodStart,
                              )
                            : null;
                          const barWidth = maxPrice > 0
                            ? `${Math.max(3, ((point.averageModalPrice ?? 0) / maxPrice) * 100)}%`
                            : '0%';
                          return (
                            <View
                              key={point.periodStart}
                              style={styles.trendChartInline40}
                            >
                              <Text style={styles.priceDate}>
                                {formatPriceDate(point.periodStart)}
                              </Text>
                              <Text style={styles.priceValue}>
                                {formatPrice(point.averageModalPrice)}
                              </Text>
                              <TrendBadge trend={pointTrend} />
                              <View style={styles.trendChartInline41}>
                                <View
                                  style={[styles.trendChartInline42, { width: barWidth }]}
                                />
                              </View>
                              <Text style={styles.priceSource}>
                                Min: {formatPrice(point.minimumModalPrice)} · Max: {formatPrice(point.maximumModalPrice)}
                              </Text>
                            </View>
                          );
                        })}
                        <CompactPaginationBar
                          page={safePage}
                          pageSize={TRENDS_PAGE_SIZE}
                          totalItems={trend.points.length}
                          itemLabel="dates"
                          onPageChange={setTrendPointsPage}
                        />
                      </>
                    );
                  })()}
                </>
              )}
            </View>
          </View>

          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>Data transparency</Text>
            <Text style={styles.noticeText}>{trend.verificationNotice}</Text>
            <Text style={styles.noticeText}>Source: {trend.source}</Text>
            <Text style={styles.noticeText}>{trend.dataDisclaimer}</Text>
            <Text style={styles.noticeText}>Currency: INR.</Text>
          </View>
        </>
      ) : null}
        </>
      ) : null}

      {trendPanelTab === 'agmarknet' ? (
      <View style={styles.contentCard}>
        <View style={styles.trendChartInline43}>
          <Text style={styles.sectionHeading}>AGMARKNET Daily Variety History</Text>
          <Text style={styles.sectionSubtitle}>
            Source-reported daily variety prices · Separate from verified modal-price trends
          </Text>

          <Text style={[styles.mutedText, { marginTop: 8 }]}>
            Market: APMC THIRTHAHALLI · Commodity: Arecanut
          </Text>

          <Pressable
            accessibilityRole="button"
            disabled={loadingAgmarknetHistory}
            onPress={() => void loadAgmarknetHistory()}
            style={[styles.agmarknetInline01, { opacity: loadingAgmarknetHistory ? 0.65 : 1 }]}
          >
            {loadingAgmarknetHistory ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.agmarknetInline02}>
                {agmarknetHistory.length > 0 ? 'Refresh AGMARKNET history' : 'Load AGMARKNET history'}
              </Text>
            )}
          </Pressable>

          {agmarknetHistoryError ? (
            <Text style={[styles.noticeText, { marginTop: 12 }]}>
              {agmarknetHistoryError}
            </Text>
          ) : null}

          {agmarknetHistory.length > 0 ? (() => {
            const reportedForVariety = selectedAgmarknetRecords.filter(
              (item) => item.priceStatus === 'reported' && item.price !== null,
            );
            const latestVarietyRecord = reportedForVariety[0] ?? null;
            const oldDateCandidates = reportedForVariety.slice(1);
            const activeOldRecord =
              oldDateCandidates.find((item) => item.observationDate === selectedAgmarknetOldDate) ??
              oldDateCandidates[oldDateCandidates.length - 1] ??
              latestVarietyRecord;

            const matchedForecast =
              monthlyForecast?.forecasts.find((f) =>
                f.series.toLowerCase().includes(selectedAgmarknetVariety.toLowerCase()),
              ) ?? null;

            const latestPrice = latestVarietyRecord?.price ?? null;
            const oldPrice = activeOldRecord?.price ?? null;
            const futurePrice = matchedForecast?.forecastPrice ?? null;

            const diffVsOld =
              latestPrice !== null && oldPrice !== null && oldPrice > 0
                ? ((latestPrice - oldPrice) / oldPrice) * 100
                : null;
            const diffFutureVsLatest =
              futurePrice !== null && latestPrice !== null && latestPrice > 0
                ? ((futurePrice - latestPrice) / latestPrice) * 100
                : null;

            let adviceTitle = 'SELL IN BATCHES / HOLD';
            let adviceBg: string = COLORS.amberLight;
            let adviceColor: string = COLORS.amber;
            let adviceText = 'Compare the old date, latest reported price, and forecast below before deciding.';

            if (diffFutureVsLatest !== null && latestPrice !== null && futurePrice !== null) {
              const rupeeDiff = Math.round(Math.abs(futurePrice - latestPrice));
              if (diffFutureVsLatest >= 2) {
                adviceTitle = 'CONSIDER HOLDING';
                adviceBg = COLORS.greenLight;
                adviceColor = COLORS.green;
                adviceText = `Experimental forecast for ${monthlyForecast?.targetMonth} is +${diffFutureVsLatest.toFixed(1)}% (₹${rupeeDiff.toLocaleString('en-IN')}/qtl higher) than the latest price. Holding can be considered if storage and cash flow allow.`;
              } else if (diffFutureVsLatest <= -2) {
                adviceTitle = 'CONSIDER SELLING NOW';
                adviceBg = COLORS.redPale;
                adviceColor = COLORS.red;
                adviceText = `Experimental forecast for ${monthlyForecast?.targetMonth} is ${diffFutureVsLatest.toFixed(1)}% (₹${rupeeDiff.toLocaleString('en-IN')}/qtl lower) than the latest price. Selling now may protect against a potential dip.`;
              } else {
                adviceTitle = 'SELL IN BATCHES (STABLE)';
                adviceBg = COLORS.amberLight;
                adviceColor = COLORS.amber;
                adviceText = `Experimental forecast is nearly flat (${diffFutureVsLatest >= 0 ? '+' : ''}${diffFutureVsLatest.toFixed(1)}%) vs latest price. Selling part of your stock now and holding the rest reduces risk.`;
              }
            } else if (diffVsOld !== null) {
              if (diffVsOld >= 2) {
                adviceTitle = 'RECENT TREND: RISING';
                adviceBg = COLORS.greenLight;
                adviceColor = COLORS.green;
                adviceText = `Price is up +${diffVsOld.toFixed(1)}% vs ${formatPriceDate(activeOldRecord!.observationDate)}. No monthly forecast is available for ${selectedAgmarknetVariety}.`;
              } else if (diffVsOld <= -2) {
                adviceTitle = 'RECENT TREND: EASING';
                adviceBg = COLORS.amberLight;
                adviceColor = COLORS.amber;
                adviceText = `Price is down ${diffVsOld.toFixed(1)}% vs ${formatPriceDate(activeOldRecord!.observationDate)}. No monthly forecast is available for ${selectedAgmarknetVariety}.`;
              } else {
                adviceTitle = 'RECENT TREND: STABLE';
                adviceBg = COLORS.amberLight;
                adviceColor = COLORS.amber;
                adviceText = `Price is steady (${diffVsOld >= 0 ? '+' : ''}${diffVsOld.toFixed(1)}%) vs ${formatPriceDate(activeOldRecord!.observationDate)}. No monthly forecast is available for ${selectedAgmarknetVariety}.`;
              }
            }

            const chartBars = [...reportedForVariety]
              .slice(0, 7)
              .reverse()
              .map((r) => ({
                key: r.observationDate,
                label: new Date(`${r.observationDate}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
                value: r.price ?? 0,
                kind: r.observationDate === latestVarietyRecord?.observationDate
                  ? 'latest'
                  : r.observationDate === activeOldRecord?.observationDate
                    ? 'old'
                    : 'past',
              }));

            if (
              activeOldRecord &&
              activeOldRecord.price !== null &&
              !chartBars.some((b) => b.key === activeOldRecord.observationDate)
            ) {
              chartBars.unshift({
                key: activeOldRecord.observationDate,
                label: new Date(`${activeOldRecord.observationDate}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
                value: activeOldRecord.price,
                kind: 'old',
              });
            }

            if (futurePrice !== null) {
              chartBars.push({
                key: 'forecast',
                label: 'Forecast',
                value: futurePrice,
                kind: 'forecast',
              });
            }

            const chartMax = Math.max(1, ...chartBars.map((b) => b.value));

            return (
            <>
              <Text style={[styles.filterLabel, { marginTop: 14 }]}>
                1. SELECT VARIETY
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.agmarknetInline10}>
                  {agmarknetVarieties.map((variety) => {
                    const selected = variety === selectedAgmarknetVariety;
                    return (
                      <Pressable
                        key={variety}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => {
                          setSelectedAgmarknetVariety(variety);
                          setSelectedAgmarknetOldDate('');
                          setAgmarknetPage(1);
                        }}
                        style={[styles.agmarknetInline11, { backgroundColor: selected ? COLORS.green : COLORS.greenLight, borderColor: selected ? COLORS.green : COLORS.border }]}
                      >
                        <Text style={[styles.agmarknetInline12, { color: selected ? COLORS.white : COLORS.text }]}>
                          {variety}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              {oldDateCandidates.length > 0 ? (
                <>
                  <Text style={[styles.filterLabel, { marginTop: 10 }]}>
                    2. PICK AN OLD DATE TO COMPARE
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.agmarknetInline10}>
                      {oldDateCandidates.map((item) => {
                        const selected = item.observationDate === activeOldRecord?.observationDate;
                        return (
                          <Pressable
                            key={item.observationDate}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            onPress={() => setSelectedAgmarknetOldDate(item.observationDate)}
                            style={[styles.agmarknetInline11, { backgroundColor: selected ? COLORS.amber : COLORS.greenLight, borderColor: selected ? COLORS.amber : COLORS.border }]}
                          >
                            <Text style={[styles.agmarknetInline12, { color: selected ? COLORS.white : COLORS.text }]}>
                              {formatPriceDate(item.observationDate)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                </>
              ) : null}

              {latestVarietyRecord ? (
                <>
                  <View style={[styles.agmarknetInline03, { marginTop: 12 }]}>
                    <View style={[styles.agmarknetInline04, { flex: 1, backgroundColor: COLORS.amberLight }]}>
                      <Text style={styles.priceSource}>OLD DATE PRICE</Text>
                      <Text style={styles.agmarknetInline05}>{formatPrice(oldPrice)}</Text>
                      <Text style={styles.priceSource}>
                        {activeOldRecord ? formatPriceDate(activeOldRecord.observationDate) : '—'}
                      </Text>
                    </View>
                    <View style={[styles.agmarknetInline06, { flex: 1 }]}>
                      <Text style={styles.priceSource}>LATEST PRICE</Text>
                      <Text style={[styles.agmarknetInline07, { color: COLORS.green }]}>{formatPrice(latestPrice)}</Text>
                      <Text style={styles.priceSource}>
                        {formatPriceDate(latestVarietyRecord.observationDate)}
                        {diffVsOld !== null ? ` (${diffVsOld >= 0 ? '+' : ''}${diffVsOld.toFixed(1)}%)` : ''}
                      </Text>
                    </View>
                    <View style={[styles.agmarknetInline08, { flex: 1, backgroundColor: COLORS.bluePale }]}>
                      <Text style={styles.priceSource}>FUTURE FORECAST</Text>
                      <Text style={[styles.agmarknetInline09, { color: COLORS.blue }]}>
                        {futurePrice !== null ? formatPrice(futurePrice) : 'N/A'}
                      </Text>
                      <Text style={styles.priceSource}>
                        {futurePrice !== null
                          ? `${monthlyForecast?.targetMonth ?? 'Next month'}${diffFutureVsLatest !== null ? ` (${diffFutureVsLatest >= 0 ? '+' : ''}${diffFutureVsLatest.toFixed(1)}%)` : ''}`
                          : 'No model for variety'}
                      </Text>
                    </View>
                  </View>

                  {chartBars.length > 1 ? (
                    <View style={{ marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border }}>
                      <Text style={styles.filterLabel}>PRICE COMPARISON GRAPH (₹ / QUINTAL)</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingTop: 18, paddingBottom: 4 }}>
                          {chartBars.map((bar) => {
                            const barHeight = Math.max(18, Math.round((bar.value / chartMax) * 90));
                            const barColor =
                              bar.kind === 'forecast'
                                ? COLORS.blue
                                : bar.kind === 'latest'
                                  ? COLORS.green
                                  : bar.kind === 'old'
                                    ? COLORS.amber
                                    : COLORS.greenBorder;
                            return (
                              <View key={bar.key} style={{ alignItems: 'center', width: 58 }}>
                                <Text style={{ fontSize: 9, fontWeight: '800', color: COLORS.text, marginBottom: 4 }}>
                                  ₹{Math.round(bar.value).toLocaleString('en-IN')}
                                </Text>
                                <View
                                  style={{
                                    width: 24,
                                    height: barHeight,
                                    borderRadius: 6,
                                    backgroundColor: barColor,
                                  }}
                                />
                                <Text style={{ fontSize: 9, fontWeight: bar.kind !== 'past' ? '800' : '600', color: COLORS.mutedStrong, marginTop: 5, textAlign: 'center' }}>
                                  {bar.label}
                                </Text>
                              </View>
                            );
                          })}
                        </View>
                      </ScrollView>
                      <Text style={[styles.priceSource, { marginTop: 6 }]}>
                        Amber: Selected old date · Green: Latest reported · Blue: Experimental forecast
                      </Text>
                    </View>
                  ) : null}

                  <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: adviceBg, borderWidth: 1, borderColor: COLORS.border }}>
                    <Text style={{ fontSize: 11, fontWeight: '900', color: adviceColor, letterSpacing: 0.6 }}>
                      FARMER SUGGESTION: {adviceTitle}
                    </Text>
                    <Text style={[styles.mutedText, { marginTop: 4, color: COLORS.text }]}>
                      {adviceText}
                    </Text>
                    <Text style={[styles.priceSource, { marginTop: 6 }]}>
                      Indicative guidance from historical & experimental forecast data — not a guaranteed price or trading advice.
                    </Text>
                  </View>
                </>
              ) : null}

              {(() => {
                const totalPages = Math.max(1, Math.ceil(selectedAgmarknetRecords.length / TRENDS_PAGE_SIZE));
                const safePage = Math.min(agmarknetPage, totalPages);
                const pageRows = selectedAgmarknetRecords.slice(
                  (safePage - 1) * TRENDS_PAGE_SIZE,
                  safePage * TRENDS_PAGE_SIZE,
                );
                return (
                  <>
                    {pageRows.map((item) => (
                      <View
                        key={`${item.variety}-${item.observationDate}`}
                        style={styles.agmarknetInline13}
                      >
                        <View style={styles.agmarknetInline14}>
                          <Text style={styles.agmarknetInline15}>
                            {formatPriceDate(item.observationDate)}
                          </Text>
                          <Text style={[styles.agmarknetInline16, { color: item.priceStatus === 'reported' ? COLORS.green : COLORS.muted }]}>
                            {item.priceStatus === 'reported' && item.price !== null
                              ? formatPrice(item.price)
                              : 'NR'}
                          </Text>
                        </View>
                        <Text style={styles.priceSource}>
                          {item.priceStatus === 'reported'
                            ? `Source-reported price · ${item.unit}`
                            : 'Not reported by source (NR) · Not treated as zero'}
                        </Text>
                      </View>
                    ))}
                    <CompactPaginationBar
                      page={safePage}
                      pageSize={TRENDS_PAGE_SIZE}
                      totalItems={selectedAgmarknetRecords.length}
                      itemLabel="rows"
                      onPageChange={setAgmarknetPage}
                    />
                  </>
                );
              })()}

              <View style={styles.agmarknetInline17}>
                <Text style={styles.noticeText}>
                  Source: AGMARKNET 2.0 · Unit: Rs./Quintal. These are source-reported daily variety prices, not verified modal-price averages or forecasts.
                </Text>
              </View>
            </>
            );
          })() : null}
        </View>
      </View>
      ) : null}

      {trendPanelTab === 'mamcos' ? (
      <View style={styles.contentCard}>
        <View style={styles.agmarknetInline18}>
          <Text style={styles.sectionHeading}>MAMCOS Cooperative Branch History</Text>
          <Text style={styles.sectionSubtitle}>
            Source-reported arecanut branch rates · Separate from AGMARKNET APMC prices
          </Text>

          <Pressable
            accessibilityRole="button"
            disabled={loadingMamcosHistory}
            onPress={() => void loadMamcosHistory()}
            style={[styles.mamcosInline01, { opacity: loadingMamcosHistory ? 0.65 : 1 }]}
          >
            {loadingMamcosHistory ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.mamcosInline02}>
                {mamcosHistory.length > 0 ? 'Refresh MAMCOS history' : 'Load MAMCOS history'}
              </Text>
            )}
          </Pressable>

          {mamcosHistoryError ? (
            <Text style={[styles.noticeText, { marginTop: 12 }]}>
              {mamcosHistoryError}
            </Text>
          ) : null}

          {mamcosHistory.length > 0 ? (
            <>
              <View style={styles.mamcosInline03}>
                <View style={styles.mamcosInline04}>
                  <Text style={styles.priceSource}>TOTAL ENTRIES</Text>
                  <Text style={styles.mamcosInline05}>
                    {mamcosHistory.length}
                  </Text>
                </View>
                <View style={styles.mamcosInline06}>
                  <Text style={styles.priceSource}>BRANCHES</Text>
                  <Text style={styles.mamcosInline07}>
                    {mamcosBranches.length}
                  </Text>
                </View>
              </View>

              <Text style={[styles.filterLabel, { marginTop: 16 }]}>SELECT BRANCH</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.mamcosInline08}>
                  {mamcosBranches.map((branch) => {
                    const selected = branch === selectedMamcosBranch;
                    return (
                      <Pressable
                        key={branch}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => {
                          setSelectedMamcosBranch(branch);
                          const firstVariety = mamcosHistory
                            .filter((item) => item.branch === branch)
                            .map((item) => item.variety)
                            .sort()[0] ?? '';
                          setSelectedMamcosVariety(firstVariety);
                          setMamcosPage(1);
                        }}
                        style={[styles.mamcosInline09, { backgroundColor: selected ? COLORS.green : COLORS.greenLight, borderColor: selected ? COLORS.green : COLORS.border }]}
                      >
                        <Text style={[styles.mamcosInline10, { color: selected ? COLORS.white : COLORS.text }]}>
                          {branch}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              <Text style={[styles.filterLabel, { marginTop: 10 }]}>SELECT VARIETY</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.mamcosInline11}>
                  {mamcosVarieties.map((variety) => {
                    const selected = variety === selectedMamcosVariety;
                    return (
                      <Pressable
                        key={variety}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => {
                          setSelectedMamcosVariety(variety);
                          setMamcosPage(1);
                        }}
                        style={[styles.mamcosInline12, { backgroundColor: selected ? COLORS.green : COLORS.greenLight, borderColor: selected ? COLORS.green : COLORS.border }]}
                      >
                        <Text style={[styles.mamcosInline13, { color: selected ? COLORS.white : COLORS.text }]}>
                          {variety}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              {(() => {
                const totalPages = Math.max(1, Math.ceil(selectedMamcosRecords.length / TRENDS_PAGE_SIZE));
                const safePage = Math.min(mamcosPage, totalPages);
                const pageRows = selectedMamcosRecords.slice(
                  (safePage - 1) * TRENDS_PAGE_SIZE,
                  safePage * TRENDS_PAGE_SIZE,
                );
                return (
                  <>
                    {pageRows.map((item) => (
                      <View
                        key={`${item.branch}-${item.variety}-${item.observationDate}`}
                        style={styles.mamcosInline14}
                      >
                        <Text style={styles.mamcosInline15}>
                          {formatPriceDate(item.observationDate)}
                        </Text>
                        <View style={styles.mamcosInline16}>
                          {[
                            { label: 'MINIMUM', value: item.minimumPrice },
                            { label: 'MAXIMUM', value: item.maximumPrice },
                          ].map((price) => (
                            <View key={price.label} style={styles.mamcosInline17}>
                              <Text style={styles.priceSource}>{price.label}</Text>
                              <Text style={styles.mamcosInline18}>
                                {formatPrice(price.value)}
                              </Text>
                            </View>
                          ))}
                          <View style={styles.mamcosInline19}>
                            <Text style={styles.priceSource}>AVERAGE</Text>
                            <Text style={[styles.mamcosInline20, { color: item.averagePrice === null ? COLORS.muted : COLORS.text }]}>
                              {item.averagePrice === null ? 'Not reported' : formatPrice(item.averagePrice)}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.priceSource, { marginTop: 7 }]}>
                          {item.branchSource ?? item.branch} · {item.varietySource ?? item.variety} · {item.unit}
                        </Text>
                      </View>
                    ))}
                    <CompactPaginationBar
                      page={safePage}
                      pageSize={TRENDS_PAGE_SIZE}
                      totalItems={selectedMamcosRecords.length}
                      itemLabel="rows"
                      onPageChange={setMamcosPage}
                    />
                  </>
                );
              })()}

              <View style={styles.mamcosInline21}>
                <Text style={styles.noticeText}>
                  Source: MAMCOS · Unit: Rs./Quintal. These are cooperative branch rates, not APMC modal prices. Missing averages remain unavailable and are not treated as zero.
                </Text>
              </View>
            </>
          ) : null}
        </View>
      </View>
      ) : null}

      {trendPanelTab === 'forecast' ? (
      <View style={styles.contentCard}>
          <View style={styles.remainingInline13}>
            <View style={styles.remainingInline14}>
              <View style={styles.remainingInline15}>
                <Text style={styles.sectionHeading}>Experimental monthly forecast</Text>
                <Text style={styles.sectionSubtitle}>
                  Model estimates · Separate from historical observations
                </Text>
              </View>
              <View style={styles.remainingInline16}>
                <Text style={styles.remainingInline17}>
                  EXPERIMENTAL
                </Text>
              </View>
            </View>

            <View style={styles.forecastHorizonPanel}>
              <Text style={styles.forecastPanelTitle}>Forecast horizon</Text>
              <View style={styles.forecastHorizonRow}>
                {['1 day', '3 days', '1 week', '2 weeks'].map((label) => (
                  <View key={label} style={styles.forecastHorizonUnavailable}>
                    <Text style={styles.forecastHorizonUnavailableText}>{label}</Text>
                  </View>
                ))}
                <View style={styles.forecastHorizonActive}>
                  <Text style={styles.forecastHorizonActiveText}>1 month</Text>
                </View>
                <View style={styles.forecastHorizonUnavailable}>
                  <Text style={styles.forecastHorizonUnavailableText}>3 months</Text>
                </View>
              </View>
              <Text style={styles.forecastSupportNote}>
                Monthly forecasts are currently supported. Other horizons will appear when validated forecasting services are available.
              </Text>
            </View>
            {loadingForecast ? (
              <View style={styles.remainingInline18}>
                <ActivityIndicator color={COLORS.green} />
                <Text style={styles.mutedText}>Loading monthly forecasts...</Text>
              </View>
            ) : forecastError ? (
              <View style={styles.remainingInline19}>
                <Text style={styles.noticeText}>{forecastError}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void loadMonthlyForecast()}
                  style={styles.remainingInline20}
                >
                  <Text style={styles.remainingInline21}>
                    Retry forecast
                  </Text>
                </Pressable>
              </View>
            ) : monthlyForecast ? (
              <>
                <Text style={styles.remainingInline22}>
                  {monthlyForecast.market} · {monthlyForecast.commodity}
                </Text>
                <Text style={styles.mutedText}>
                  Target month: {monthlyForecast.targetMonth} · Based on completed data through {monthlyForecast.latestCompletedMonth}
                </Text>

                {monthlyForecast.forecasts.map((item) => (
                  <View
                    key={item.series}
                    style={styles.remainingInline23}
                  >
                    <View style={styles.remainingInline24}>
                      <Text style={styles.remainingInline25}>
                        {item.series}
                      </Text>
                      <Text style={styles.remainingInline26}>
                        {formatPrice(item.forecastPrice)}
                      </Text>
                    </View>

                    <Text style={styles.priceSource}>
                      Unit: {item.unit}
                    </Text>

                    {item.historicalMaeReferenceBand ? (
                      <Text style={styles.priceSource}>
                        Historical MAE reference range: {formatPrice(item.historicalMaeReferenceBand.lower)}
                        {' – '}
                        {formatPrice(item.historicalMaeReferenceBand.upper)}
                      </Text>
                    ) : null}

                    <View style={styles.forecastComparison}>
                      <Text style={styles.forecastPanelTitle}>Price comparison</Text>
                      <Text style={styles.forecastComparisonLabel}>
                        Latest completed: {formatPrice(item.latestCompletedPrice)}
                      </Text>
                      <View style={styles.forecastBarTrack}>
                        <View style={[
                          styles.forecastBarActual,
                          { width: `${Math.max(2, item.latestCompletedPrice / Math.max(item.latestCompletedPrice, item.forecastPrice, 1) * 100)}%` },
                        ]} />
                      </View>
                      <Text style={styles.forecastComparisonLabel}>
                        Forecast: {formatPrice(item.forecastPrice)}
                      </Text>
                      <View style={styles.forecastBarTrack}>
                        <View style={[
                          styles.forecastBarPrediction,
                          { width: `${Math.max(2, item.forecastPrice / Math.max(item.latestCompletedPrice, item.forecastPrice, 1) * 100)}%` },
                        ]} />
                      </View>
                      {item.latestCompletedPrice > 0 ? (
                        <Text style={styles.forecastChangeText}>
                          Change vs latest completed price: {(((item.forecastPrice - item.latestCompletedPrice) / item.latestCompletedPrice) * 100).toFixed(2)}%
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.priceSource}>
                      Selected model: {item.selectedModelLabel}
                    </Text>
                    {item.backtestMetrics.mape_percent != null ? (
                      <Text style={styles.priceSource}>
                        Backtest MAPE: {item.backtestMetrics.mape_percent.toFixed(2)}%
                      </Text>
                    ) : null}
                    {item.backtestMetrics.direction_accuracy_percent != null ? (
                      <Text style={styles.priceSource}>
                        Backtest direction accuracy: {item.backtestMetrics.direction_accuracy_percent.toFixed(2)}%
                      </Text>
                    ) : null}
                    <Text style={styles.priceSource}>
                      Training observations: {item.trainingObservations}
                    </Text>
                  </View>
                ))}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void Share.share({
                      message: [
                        'KRUSHIK AI — Experimental Monthly Market Forecast',
                        `${monthlyForecast.market} · ${monthlyForecast.commodity}`,
                        `Target month: ${monthlyForecast.targetMonth}`,
                        `Latest completed month: ${monthlyForecast.latestCompletedMonth}`,
                        ...monthlyForecast.forecasts.map((item) =>
                          `${item.series}: forecast ${formatPrice(item.forecastPrice)}; latest completed ${formatPrice(item.latestCompletedPrice)}; unit ${item.unit}`
                        ),
                        monthlyForecast.disclaimer,
                        monthlyForecast.referenceBandDisclosure,
                        'Experimental estimates only. Not guaranteed prices or trading recommendations.',
                      ].join('\n'),
                    });
                  }}
                  style={styles.forecastShareButton}
                >
                  <Text style={styles.forecastShareButtonText}>Share forecast</Text>
                </Pressable>
                                {monthlyForecast.skippedSeries.length > 0 ? (
                  <View style={styles.remainingInline27}>
                    <Text style={styles.remainingInline28}>
                      Not forecast
                    </Text>
                    {monthlyForecast.skippedSeries.map((item) => (
                      <Text key={item.series} style={styles.priceSource}>
                        {item.series}: {item.reason}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {monthlyForecast.targetMonthHasPartialSourceObservations ? (
                  <Text style={styles.priceSource}>
                    Partial source observations exist for the target month; they were excluded from completed-month training data.
                  </Text>
                ) : null}

                <View style={styles.remainingInline29}>
                  <Text style={styles.noticeText}>
                    {monthlyForecast.disclaimer}
                  </Text>
                  <Text style={styles.noticeText}>
                    {monthlyForecast.referenceBandDisclosure}
                  </Text>
                  <Text style={styles.noticeText}>
                    These estimates are experimental and are not production-approved. They are not guaranteed prices or trading recommendations.
                  </Text>
                </View>
              </>
            ) : (
              <Text style={styles.noticeText}>No monthly forecast is currently available.</Text>
            )}
          </View>
        </View>
      ) : null}
    </>
  );
}

function AlertsScreen() {
  return (
    <>
      <SectionTitle
        title="Price alerts"
        subtitle="Stay informed about market movements"
      />
      <View style={styles.contentCard}>
        <EmptyState
          symbol="♧"
          title="Alerts are coming next"
          description="Alert rules, notification permissions and delivery settings have not been connected yet."
        />
      </View>
    </>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('Home');
  const [selectedMarketCategory, setSelectedMarketCategory] =
    useState<CommodityCategoryFilter>('all');
  const [tabHistory, setTabHistory] = useState<Tab[]>([]);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [introReady, setIntroReady] = useState<boolean | null>(null);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [userTier, setUserTier] = useState<UserTier>('free');
  const [walletModalVisible, setWalletModalVisible] = useState<boolean>(false);

  const navigateTo = (nextTab: Tab) => {
    if (nextTab === activeTab) return;
    setTabHistory((prev) => [...prev.slice(-15), activeTab]);
    setActiveTab(nextTab);
  };

  const goBack = () => {
    setTabHistory((prev) => {
      if (prev.length === 0) {
        setActiveTab('Home');
        return prev;
      }
      const previousTab = prev[prev.length - 1];
      setActiveTab(previousTab);
      return prev.slice(0, -1);
    });
  };

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem('krushik_ai_onboarding_terratech_20261203')
      .then((value) => {
        if (active) setIntroReady(value !== 'completed');
      })
      .catch(() => {
        if (active) setIntroReady(true);
      });
    return () => { active = false; };
  }, []);

  const completeIntro = async () => {
    try {
      await AsyncStorage.setItem('krushik_ai_onboarding_terratech_20261203', 'completed');
    } catch (error) {
      console.error('Could not save onboarding completion:', error);
    }
    setIntroReady(false);
  };
  const [records, setRecords] = useState<PriceRecord[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [watchlistReady, setWatchlistReady] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPrices = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `${API_BASE_URL}/market-intelligence/prices?page=1&limit=100`
      );

      if (!response.ok) {
        throw new Error(`Market API returned HTTP ${response.status}.`);
      }

      const body: any = await response.json();

      if (body?.success !== true) {
        throw new Error('The market API did not confirm a successful response.');
      }

      const candidates = Array.isArray(body.data)
        ? body.data
        : Array.isArray(body.data?.records)
          ? body.data.records
          : Array.isArray(body.records)
            ? body.records
            : [];

      const verified = candidates.filter(
        (item: any) =>
          item &&
          item.verificationStatus === 'verified' &&
          typeof item.id === 'string'
      );

      setRecords(verified);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to the market API.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrices();
  }, []);

  

  useEffect(() => {
    let active = true;

    const restoreWatchlist = async () => {
      try {
        const stored = await AsyncStorage.getItem(WATCHLIST_STORAGE_KEY);
        if (!active) return;

        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            const validItems = parsed.filter(
              (item) =>
                item &&
                typeof item.key === 'string' &&
                typeof item.commodity === 'string' &&
                typeof item.market === 'string'
            );
            setWatchlist(validItems);
          }
        }
      } catch (storageError) {
        console.error('Could not restore local Watchlist:', storageError);
      } finally {
        if (active) setWatchlistReady(true);
      }
    };

    restoreWatchlist();
    return () => {
      active = false;
    };
  }, []);

  const toggleWatchlist = async (record: PriceRecord) => {
    if (!watchlistReady) return;

    const key = makeWatchlistKey(record);
    const exists = watchlist.some((item) => item.key === key);
    const next = exists
      ? watchlist.filter((item) => item.key !== key)
      : [
          ...watchlist,
          {
            key,
            recordId: record.id,
            commodity: record.commodity,
            market: record.market,
            variety: record.variety,
            grade: record.grade,
            source: record.source,
            priceDate: record.priceDate,
          },
        ];

    setWatchlist(next);
    try {
      await AsyncStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
    } catch (storageError) {
      setWatchlist(watchlist);
      console.error('Could not save local Watchlist:', storageError);
    }
  };

  const removeWatchlistItem = async (key: string) => {
    const next = watchlist.filter((item) => item.key !== key);
    setWatchlist(next);
    try {
      await AsyncStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
    } catch (storageError) {
      setWatchlist(watchlist);
      console.error('Could not update local Watchlist:', storageError);
    }
  };
  const trendMap = useMemo(() => computePriceTrends(records), [records]);

  const openAuth = (mode: AuthMode) => {
    setAuthMode(mode);
    navigateTo('Auth');
  };

const renderScreen = () => {
    switch (activeTab) {
      case 'Farm':
        return <FarmManagementScreen />;
      case 'Markets':
      case 'Mandis':
        return (
          <MandisScreen
            records={records}
            trendMap={trendMap}
            loading={loading}
            error={error}
            onRefresh={loadPrices}
            watchlistKeys={watchlist.map((item) => item.key)}
            watchlistReady={watchlistReady}
            onToggleWatchlist={toggleWatchlist}
            selectedCategory={selectedMarketCategory}
            onSelectCategory={setSelectedMarketCategory}
          />
        );
      case 'Watchlist':
        return (
          <WatchlistScreen
            records={records}
            trendMap={trendMap}
            items={watchlist}
            ready={watchlistReady}
            onRemove={removeWatchlistItem}
          />
        );
      case 'Trends':
        return <TrendsScreen records={records} />;
      case 'Alerts':
        return <AlertsScreen />;
      case 'Profile':
        return <ProfileSettingsScreen onOpenAuth={openAuth} />;
      case 'Auth':
        return (
          <AuthScreen
            initialMode={authMode}
            onBack={goBack}
          />
        );
      case 'Assistant':
        return <AiAssistantScreen />;
      case 'Trade':
        return <SuperAppModuleScreen kind="Trade" />;
      case 'Marketplace':
        return <SuperAppModuleScreen kind="Marketplace" />;
      case 'Help':
        return <SuperAppModuleScreen kind="Help" onNavigate={(tab) => navigateTo(tab as Tab)} />;
      default:
        return (
          <HomeScreen
            navigate={navigateTo}
            records={records}
            trendMap={trendMap}
            loading={loading}
            error={error}
            onRefresh={loadPrices}
            watchlist={watchlist}
            walletBalance={walletBalance}
            userTier={userTier}
            onOpenWallet={() => setWalletModalVisible(true)}
            onQuickTopUp={(amt) => setWalletBalance((b) => b + amt)}
            onOpenCategory={(cat) => {
              setSelectedMarketCategory(cat);
              navigateTo('Mandis');
            }}
          />
        );
    }
  };

  if (introReady === null) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  if (introReady) {
    return <SwipeOnboardingScreen onComplete={completeIntro} />;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.app}>
        <View style={styles.sharedHeader}>
          <View style={styles.sharedHeaderBrand}>
            <View style={styles.sharedHeaderMark}>
              <Text style={styles.sharedHeaderMarkText}>K</Text>
            </View>
            <View style={styles.sharedHeaderBrandCopy}>
              <Text style={styles.sharedHeaderBrandName}>KRUSHIK AI</Text>
              <Text style={styles.sharedHeaderTagline}>SMARTER FARMING. BETTER FUTURES.</Text>
            </View>
          </View>
          <View style={styles.sharedHeaderRight}>
            <View style={styles.sharedHeaderSection}>
              <Text style={styles.sharedHeaderSectionText}>{activeTab.toUpperCase()}</Text>
            </View>
            <View style={styles.sharedHeaderActions}>
              <Pressable
                style={styles.sharedHeaderAction}
                onPress={() => navigateTo('Alerts')}
                accessibilityRole="button"
                accessibilityLabel="Open notifications and alerts"
              >
                <Feather name="bell" size={19} color={COLORS.accentText} />
              </Pressable>
              <Pressable
                style={styles.sharedHeaderAction}
                onPress={() => navigateTo('Profile')}
                accessibilityRole="button"
                accessibilityLabel="Open profile and settings"
              >
                <Feather name="user" size={19} color={COLORS.accentText} />
              </Pressable>
            </View>
          </View>
        </View>
        <SuperAppSecondaryNav activeTab={activeTab} onNavigate={(tab) => navigateTo(tab as Tab)} />
        {activeTab !== 'Home' ? (
          <View style={styles.backNavBar}>
            <Pressable
              onPress={goBack}
              accessibilityRole="button"
              accessibilityLabel="Go back to previous screen"
              style={styles.backNavBtn}
            >
              <Feather name="arrow-left" size={14} color={COLORS.forestDeep} />
              <Text style={styles.backNavBtnText}>Back</Text>
            </Pressable>
            <Text style={styles.backNavBreadcrumb} numberOfLines={1}>
              {tabHistory.length > 0 ? `${tabHistory[tabHistory.length - 1]} / ` : ''}{activeTab}
            </Text>
            <Pressable
              onPress={() => navigateTo('Home')}
              accessibilityRole="button"
              accessibilityLabel="Go to Home"
              style={styles.backNavHomeBtn}
            >
              <Feather name="home" size={13} color={COLORS.green} />
              <Text style={styles.backNavHomeText}>Home</Text>
            </Pressable>
          </View>
        ) : null}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {renderScreen()}
          <Text style={styles.footer}>© 2026 AalgoLabs (OPC) PVT. LTD. All rights reserved.</Text>
        </ScrollView>
        <View style={styles.bottomNav}>
          {tabs.map((tab) => {
            const selected = activeTab === tab.name;
            return (
              <Pressable
                key={tab.name}
                style={[
                  styles.navItem,
                  selected ? {
                    backgroundColor: COLORS.accent,
                    borderWidth: 1,
                    borderColor: COLORS.accent,
                  } : null,
                ]}
                onPress={() => navigateTo(tab.name)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={tab.name}
              >
                <Text
                  style={[
                    styles.navSymbol,
                    selected && styles.navSymbolActive,
                    selected && { color: COLORS.accentText },
                  ]}
                >
                  {tab.symbol}
                </Text>
                <Text
                  style={[
                    styles.navLabel,
                    selected && styles.navLabelActive,
                    selected && { color: COLORS.accentText, fontWeight: '900' },
                  ]}
                >
                  {tab.name}
                </Text>
                {selected ? <View style={styles.navIndicator} /> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
      <WalletModal
        visible={walletModalVisible}
        onClose={() => setWalletModalVisible(false)}
        balance={walletBalance}
        tier={userTier}
        onAddMoney={(amount) => setWalletBalance((b) => b + amount)}
        onSelectTier={(tier) => setUserTier(tier)}
      />
    </SafeAreaView>
  );
}


// KRUSHIK_AI_PREMIUM_MOBILE_OVERRIDES_V1
// Centralized premium presentation layer.
// Uses the existing design-token palette and preserves screen logic.
const premiumOverrides = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  app: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 112,
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
  },
  sectionTitle: {
    marginTop: 8,
    marginBottom: 20,
  },
  sectionHeading: {
    color: COLORS.text,
    fontSize: 23,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  sectionSubtitle: {
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 7,
  },

  // Home identity and hero
  homeInline01: {
    marginBottom: 20,
  },
  homeInline02: {
    color: COLORS.green,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 2,
  },
  homeInline03: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.green,
    borderRadius: 28,
    padding: 23,
    minHeight: 178,
    marginTop: 16,
    marginBottom: 18,
    overflow: 'hidden',
  },
  homeInline04: {
    flex: 1,
    paddingRight: 10,
  },
  homeInline05: {
    color: COLORS.white,
    fontSize: 29,
    fontWeight: '900',
    letterSpacing: -0.8,
    lineHeight: 35,
  },
  homeInline06: {
    color: COLORS.greenLight,
    fontSize: 13,
    lineHeight: 21,
    marginTop: 10,
  },
  homeInline07: {
    width: 66,
    height: 66,
    borderRadius: 23,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeInline08: {
    color: COLORS.green,
    fontSize: 34,
    fontWeight: '900',
  },
  homeInline09: {
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 21,
    marginBottom: 25,
  },
  homeInline10: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  homeInline11: {
    color: COLORS.text,
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '900',
    marginTop: 10,
  },
  homeInline12: {
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 21,
    marginTop: 8,
  },
  homeInline13: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.green,
    borderRadius: 15,
    paddingHorizontal: 19,
    paddingVertical: 14,
    marginTop: 18,
  },
  homeInline14: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
  },
  homeInline15: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 13,
  },
  homeInline16: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  homeInline17: {
    flex: 1,
  },
  homeInline18: {
    color: COLORS.text,
    fontSize: 21,
    fontWeight: '900',
  },
  homeInline19: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 5,
  },
  homeInline20: {
    backgroundColor: COLORS.greenLight,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 13,
  },
  homeInline21: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '800',
  },
  homeInline22: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
  },
  homeInline23: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 9,
  },
  homeInline24: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 24,
  },
  homeInline25: {
    color: COLORS.text,
    fontSize: 21,
    fontWeight: '900',
    marginBottom: 5,
  },
  homeInline26: {
    color: COLORS.muted,
    fontSize: 12,
    marginBottom: 15,
  },
  homeInline27: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 19,
    padding: 15,
    marginBottom: 11,
  },
  homeInline28: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeInline29: {
    color: COLORS.green,
    fontSize: 21,
    fontWeight: '800',
  },
  homeInline30: {
    flex: 1,
    paddingHorizontal: 13,
  },
  homeInline31: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },
  homeInline32: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 4,
  },
  homeInline33: {
    color: COLORS.green,
    fontSize: 25,
    fontWeight: '700',
  },
  homeInline34: {
    backgroundColor: COLORS.greenLight,
    borderRadius: 19,
    padding: 17,
    marginTop: 12,
  },
  homeInline35: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: '900',
  },
  homeInline36: {
    color: COLORS.text,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 7,
  },

  // Market price cards
  priceCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    marginBottom: 15,
    shadowColor: COLORS.green,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.07,
    shadowRadius: 14,
    elevation: 3,
  },
  priceCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  priceCommodity: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '900',
  },
  priceMarket: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 5,
  },
  priceLocation: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 3,
  },
  verifiedPill: {
    backgroundColor: COLORS.greenLight,
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  verifiedText: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '900',
  },
  priceVariety: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 12,
  },
  priceValueRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginTop: 19,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  priceValueBlock: {
    flex: 1,
    minWidth: 130,
  },
  priceRangeBlock: {
    flex: 1,
    minWidth: 115,
    marginTop: 5,
  },
  priceValueLabel: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  priceValue: {
    color: COLORS.green,
    fontSize: 27,
    fontWeight: '900',
    marginTop: 6,
  },
  priceRange: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 8,
  },
  priceDisclosure: {
    backgroundColor: COLORS.greenLight,
    borderRadius: 11,
    padding: 10,
    marginTop: 15,
  },
  priceDisclosureText: {
    color: COLORS.green,
    fontSize: 10,
  },
  priceCardFooter: {
    marginTop: 13,
  },
  priceDate: {
    color: COLORS.text,
    fontSize: 10,
    fontWeight: '800',
  },
  priceSource: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 5,
  },

  // Mandi search and results
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 17,
    paddingHorizontal: 15,
    marginBottom: 17,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    minWidth: 0,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  filterLabel: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  filterHint: {
    color: COLORS.muted,
    fontSize: 11,
  },
  feedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  feedStatus: {
    color: COLORS.text,
    fontSize: 10,
    fontWeight: '900',
  },
  refreshText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '800',
  },
  feedFootnote: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 12,
  },
  remainingInline02: {
    alignSelf: 'flex-start',
    borderRadius: 13,
    paddingHorizontal: 15,
    paddingVertical: 11,
    marginTop: -5,
    marginBottom: 17,
  },
  remainingInline03: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },

  // Watchlist
  watchlistInline01: {
    backgroundColor: COLORS.green,
    borderRadius: 25,
    padding: 22,
    marginBottom: 17,
  },
  watchlistInline02: {
    color: COLORS.greenLight,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  watchlistInline03: {
    color: COLORS.white,
    fontSize: 27,
    fontWeight: '900',
    marginTop: 10,
  },
  watchlistInline04: {
    color: COLORS.greenLight,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
  },
  watchlistInline05: {
    flexDirection: 'row',
    gap: 11,
    marginBottom: 20,
  },
  watchlistInline06: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  watchlistInline10: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  watchlistInline07: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '900',
  },
  watchlistInline08: {
    color: COLORS.green,
    fontSize: 25,
    fontWeight: '900',
    marginTop: 7,
  },
  watchlistInline09: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },
  watchlistInline11: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '900',
  },
  watchlistInline12: {
    color: COLORS.green,
    fontSize: 19,
    fontWeight: '900',
    marginTop: 9,
  },
  watchlistInline13: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },
  watchlistInline15: {
    backgroundColor: COLORS.surface,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 23,
    alignItems: 'center',
  },
  watchlistInline18: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 14,
  },
  watchlistInline19: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
  },
  watchlistInline22: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  watchlistInline23: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '900',
  },
  watchlistInline25: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 15,
    overflow: 'hidden',
  },
  watchlistInline27: {
    padding: 17,
  },
  watchlistInline30: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '900',
  },
  watchlistInline31: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 5,
  },
  watchlistInline39: {
    backgroundColor: COLORS.greenLight,
    borderRadius: 16,
    padding: 15,
    marginTop: 15,
  },
  watchlistInline40: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '900',
  },
  watchlistInline41: {
    color: COLORS.green,
    fontSize: 26,
    fontWeight: '900',
    marginTop: 7,
  },
  watchlistInline55: {
    alignItems: 'center',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 12,
    marginTop: 13,
  },
  watchlistInline56: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: '900',
  },

  // Shared surfaces and empty states
  contentCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 17,
    marginBottom: 15,
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 17,
    paddingVertical: 30,
  },
  emptyIcon: {
    width: 53,
    height: 53,
    borderRadius: 18,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  emptyDescription: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
  },

  // Bottom navigation
  bottomNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 7,
    paddingTop: 9,
    paddingBottom: 9,
    minHeight: 69,
    elevation: 15,
    shadowColor: COLORS.green,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
  },
  navItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  navSymbol: {
    color: COLORS.muted,
    fontSize: 21,
    fontWeight: '700',
  },
  navSymbolActive: {
    color: COLORS.green,
  },
  navLabel: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '700',
    marginTop: 3,
  },
  navLabelActive: {
    color: COLORS.green,
    fontWeight: '900',
  },
  navIndicator: {
    width: 17,
    height: 3,
    borderRadius: 3,
    backgroundColor: COLORS.green,
    marginTop: 3,
  },
});

const baseStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  app: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: Math.round(16 * GOLDEN_RATIO),
    paddingBottom: 32,
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
  },
  greeting: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  eyebrow: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  greetingTitle: {
    color: COLORS.text,
    fontSize: 29,
    fontWeight: '900',
    marginTop: 8,
    letterSpacing: -0.7,
  },
  greetingSubtitle: {
    color: COLORS.muted,
    fontSize: 13,
    marginTop: 5,
  },
  profileCircle: {
    width: 46,
    height: 46,
    borderRadius: 17,
    backgroundColor: COLORS.greenLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileLetter: {
    color: COLORS.green,
    fontSize: 19,
    fontWeight: '800',
  },
  heroCard: {
    backgroundColor: COLORS.forestDark,
    borderRadius: 26,
    padding: 23,
    marginBottom: 28,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    shadowColor: COLORS.forestShadow,
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 5,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroEyebrow: {
    color: COLORS.greenTextLight,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.whiteOverlay,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.amberGold,
    marginRight: 6,
  },
  statusText: {
    color: COLORS.amberText,
    fontSize: 8,
    fontWeight: '800',
  },
  heroTitle: {
    color: COLORS.white,
    fontSize: 31,
    fontWeight: '900',
    marginTop: 25,
    letterSpacing: -0.8,
  },
  heroDescription: {
    color: COLORS.greenTextBright,
    fontSize: 13,
    lineHeight: 22,
    marginTop: 10,
    maxWidth: 310,
  },
  heroButton: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.white,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 13,
    marginTop: 20,
  },
  heroButtonText: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: '800',
  },
  heroFootnote: {
    color: COLORS.greenTextLight,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 13,
  },
  sectionTitle: {
    marginBottom: 17,
    marginTop: 4,
  },
  sectionHeading: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  sectionSubtitle: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 5,
    lineHeight: 19,
  },
  snapshotCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 21,
    marginBottom: 27,
    paddingHorizontal: 12,
    paddingVertical: 5,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 10,
    elevation: 2,
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 27,
  },
  emptyIcon: {
    height: 49,
    width: 49,
    borderRadius: 17,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 13,
  },
  emptySymbol: {
    color: COLORS.green,
    fontSize: 26,
    fontWeight: '700',
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyDescription: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 7,
    maxWidth: 290,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 22,
  },
  quickCard: {
    width: '48%',
    minHeight: 126,
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 12,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 9,
    elevation: 2,
  },
  quickSymbol: {
    color: COLORS.green,
    fontSize: 23,
    fontWeight: '700',
  },
  quickTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 10,
  },
  quickSubtitle: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 4,
  },
  noticeCard: {
    backgroundColor: COLORS.amberLight,
    borderWidth: 1,
    borderColor: COLORS.amberSoft,
    borderRadius: 18,
    padding: 17,
    marginBottom: 16,
  },
  noticeTitle: {
    color: COLORS.amber,
    fontSize: 13,
    fontWeight: '800',
  },
  noticeText: {
    color: COLORS.greenTextBrown,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 6,
  },
  searchBox: {
    minHeight: 54,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.greenTextPale,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    marginTop: 6,
    marginBottom: 20,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.035,
    shadowRadius: 7,
    elevation: 1,
  },
  searchSymbol: {
    color: COLORS.green,
    fontSize: 24,
    marginRight: 9,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    paddingVertical: 8,
  },
  clearSearch: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '700',
    paddingLeft: 8,
  },
  filterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 13,
  },
  filterLabel: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  filterHint: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '700',
  },
  contentCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 21,
    marginTop: 6,
    marginBottom: 15,
    paddingVertical: 4,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 10,
    elevation: 2,
  },
  priceCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 21,
    padding: 17,
    marginHorizontal: 10,
    marginBottom: 14,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 11,
    elevation: 3,
  },
  priceCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  priceCommodity: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  priceMarket: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 5,
  },
  priceLocation: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },
  verifiedPill: {
    backgroundColor: COLORS.greenLight,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.greenBorder,
  },
  verifiedText: {
    color: COLORS.green,
    fontSize: 8,
    fontWeight: '800',
  },
  priceVariety: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 9,
  },
  priceValueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
  },
  priceValueBlock: {
    flex: 1,
  },
  priceRangeBlock: {
    flex: 1,
    alignItems: 'flex-end',
  },
  priceValueLabel: {
    color: COLORS.muted,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  priceValue: {
    color: COLORS.green,
    fontSize: 25,
    fontWeight: '900',
    marginTop: 5,
    letterSpacing: -0.6,
  },
  priceRange: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 7,
    textAlign: 'right',
  },
  priceDisclosure: {
    backgroundColor: COLORS.amberLight,
    borderWidth: 1,
    borderColor: COLORS.amberSoft,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignSelf: 'flex-start',
    marginTop: 12,
  },
  priceDisclosureText: {
    color: COLORS.amber,
    fontSize: 9,
    fontWeight: '700',
  },
  priceCardFooter: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    marginTop: 11,
    paddingTop: 9,
  },
  priceDate: {
    color: COLORS.text,
    fontSize: 10,
    fontWeight: '700',
  },
  priceSource: {
    color: COLORS.muted,
    fontSize: 9,
    marginTop: 4,
  },
  feedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 10,
  },
  feedStatus: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  refreshText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '800',
  },
  loadingState: {
    alignItems: 'center',
    paddingVertical: 34,
  },
  loadingText: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 9,
  },
  inlineError: {
    color: COLORS.red,
    fontSize: 11,
    padding: 12,
  },
  feedFootnote: {
    color: COLORS.muted,
    fontSize: 9,
    lineHeight: 15,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  footer: {
    textAlign: 'center',
    color: COLORS.greenTextMuted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginTop: 18,
    marginBottom: 8,
  },
  bottomNav: {
    minHeight: 78,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingTop: 8,
    paddingBottom: 8,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.045,
    shadowRadius: 9,
    elevation: 8,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
    borderRadius: 15,
  },
  navSymbol: {
    color: COLORS.muted,
    fontSize: 22,
    fontWeight: '700',
  },
  navSymbolActive: {
    color: COLORS.green,
    fontSize: 24,
    fontWeight: '900',
  },
  navLabel: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 4,
    fontWeight: '700',
  },
  navLabelActive: {
    color: COLORS.green,
    fontWeight: '900',
    fontSize: 10,
  },
  navIndicator: {
    position: 'absolute',
    top: 0,
    width: 25,
    height: 3,
    borderRadius: 3,
    backgroundColor: COLORS.green,
  },
  homeInline01: { marginBottom: 22, paddingTop: 8 },
  homeInline02: {
          color: COLORS.green,
          fontSize: 11,
          fontWeight: '900',
          letterSpacing: 2,
        },
  homeInline03: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 9,
        },
  homeInline04: { flex: 1, paddingRight: 10 },
  homeInline05: {
              color: COLORS.text,
              fontSize: 30,
              fontWeight: '900',
              letterSpacing: -1,
            },
  homeInline06: {
              color: COLORS.muted,
              fontSize: 14,
              lineHeight: 21,
              marginTop: 7,
            },
  homeInline07: {
            width: 48,
            height: 48,
            borderRadius: 17,
            backgroundColor: COLORS.greenPaleWarm,
            alignItems: 'center',
            justifyContent: 'center',
          },
  homeInline08: { color: COLORS.green, fontSize: 24, fontWeight: '900' },
  homeInline09: {
        backgroundColor: COLORS.forestMid,
        borderRadius: 24,
        padding: 22,
        marginBottom: 27,
        overflow: 'hidden',
      },
  homeInline10: {
          color: COLORS.greenTextSoft,
          fontSize: 10,
          fontWeight: '900',
          letterSpacing: 1.8,
        },
  homeInline11: {
          color: COLORS.white,
          fontSize: 27,
          fontWeight: '900',
          lineHeight: 34,
          marginTop: 15,
        },
  homeInline12: {
          color: COLORS.greenTextPale,
          fontSize: 13,
          lineHeight: 21,
          marginTop: 10,
        },
  homeInline13: {
            alignSelf: 'flex-start',
            backgroundColor: COLORS.amberBright,
            borderRadius: 12,
            paddingHorizontal: 17,
            paddingVertical: 13,
            marginTop: 20,
            minHeight: 46,
            justifyContent: 'center',
          },
  homeInline14: { color: COLORS.forestText, fontSize: 13, fontWeight: '900' },
  homeInline15: {
          color: COLORS.greenTextPale,
          fontSize: 10,
          lineHeight: 16,
          marginTop: 15,
        },
  homeInline16: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 13,
      },
  homeInline17: { flex: 1 },
  homeInline18: { color: COLORS.text, fontSize: 21, fontWeight: '900' },
  homeInline19: { color: COLORS.muted, fontSize: 12, marginTop: 4 },
  homeInline20: {
            borderRadius: 11,
            backgroundColor: COLORS.greenPaleAlt,
            paddingHorizontal: 13,
            paddingVertical: 10,
          },
  homeInline21: { color: COLORS.green, fontSize: 12, fontWeight: '900' },
  homeInline22: { backgroundColor: COLORS.surface, borderRadius: 18, padding: 24 },
  homeInline23: { textAlign: 'center', color: COLORS.muted, marginTop: 12 },
  homeInline24: {
        color: COLORS.muted,
        fontSize: 10,
        lineHeight: 16,
        marginTop: 2,
        marginBottom: 24,
      },
  homeInline25: {
        color: COLORS.text,
        fontSize: 21,
        fontWeight: '900',
        marginBottom: 5,
      },
  homeInline26: { color: COLORS.muted, fontSize: 12, marginBottom: 14 },
  homeInline27: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: COLORS.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: COLORS.border,
            padding: 15,
            marginBottom: 10,
          },
  homeInline28: {
            width: 43,
            height: 43,
            borderRadius: 14,
            backgroundColor: COLORS.greenPaleAlt,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 13,
          },
  homeInline29: { color: COLORS.green, fontSize: 22, fontWeight: '800' },
  homeInline30: { flex: 1 },
  homeInline31: { color: COLORS.text, fontSize: 14, fontWeight: '900' },
  homeInline32: { color: COLORS.muted, fontSize: 11, marginTop: 4 },
  homeInline33: { color: COLORS.green, fontSize: 20, fontWeight: '800' },
  homeInline34: {
        backgroundColor: COLORS.amberLight,
        borderRadius: 16,
        padding: 16,
        marginTop: 8,
        marginBottom: 14,
      },
  homeInline35: { color: COLORS.greenTextDark, fontSize: 13, fontWeight: '900' },
  homeInline36: { color: COLORS.greenTextWarm, fontSize: 11, lineHeight: 18, marginTop: 6 },
  watchlistInline01: { marginBottom: 20 },
  watchlistInline02: {
          color: COLORS.green,
          fontSize: 10,
          fontWeight: '900',
          letterSpacing: 1.5,
        },
  watchlistInline03: {
          color: COLORS.text,
          fontSize: 29,
          fontWeight: '900',
          letterSpacing: -0.8,
          marginTop: 7,
        },
  watchlistInline04: {
          color: COLORS.muted,
          fontSize: 13,
          lineHeight: 20,
          marginTop: 5,
        },
  watchlistInline05: {
        flexDirection: 'row',
        gap: 11,
        marginBottom: 19,
      },
  watchlistInline06: {
          flex: 1,
          backgroundColor: COLORS.greenPaleSoft,
          borderRadius: 18,
          padding: 15,
          borderWidth: 1,
          borderColor: COLORS.greenBorderAlt,
        },
  watchlistInline07: { color: COLORS.greenMuted, fontSize: 10, fontWeight: '800' },
  watchlistInline08: {
            color: COLORS.greenStrong,
            fontSize: 27,
            fontWeight: '900',
            marginTop: 7,
          },
  watchlistInline09: { color: COLORS.greenMuted, fontSize: 10, marginTop: 2 },
  watchlistInline10: {
          flex: 1,
          backgroundColor: COLORS.bluePale,
          borderRadius: 18,
          padding: 15,
          borderWidth: 1,
          borderColor: COLORS.blueBorder,
        },
  watchlistInline11: { color: COLORS.blueMuted, fontSize: 10, fontWeight: '800' },
  watchlistInline12: {
            color: COLORS.blue,
            fontSize: 19,
            fontWeight: '900',
            marginTop: 11,
          },
  watchlistInline13: { color: COLORS.blueMuted, fontSize: 10, marginTop: 5 },
  watchlistInline14: {
          backgroundColor: COLORS.surface,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: COLORS.border,
          padding: 20,
        },
  watchlistInline15: {
          backgroundColor: COLORS.surface,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: COLORS.border,
          padding: 20,
          shadowColor: COLORS.forestDeep,
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.05,
          shadowRadius: 10,
          elevation: 2,
        },
  watchlistInline16: {
            width: 62,
            height: 62,
            borderRadius: 21,
            backgroundColor: COLORS.greenPale,
            alignItems: 'center',
            justifyContent: 'center',
            alignSelf: 'center',
            marginBottom: 14,
          },
  watchlistInline17: { fontSize: 29, color: COLORS.green },
  watchlistInline18: {
            color: COLORS.text,
            fontSize: 18,
            fontWeight: '900',
            textAlign: 'center',
          },
  watchlistInline19: {
            color: COLORS.muted,
            fontSize: 12,
            lineHeight: 19,
            textAlign: 'center',
            marginTop: 8,
          },
  watchlistInline20: {
            alignSelf: 'center',
            backgroundColor: COLORS.greenPale,
            paddingHorizontal: 14,
            paddingVertical: 9,
            borderRadius: 12,
            marginTop: 17,
          },
  watchlistInline21: { color: COLORS.green, fontWeight: '800', fontSize: 11 },
  watchlistInline22: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
          },
  watchlistInline23: {
              color: COLORS.text,
              fontSize: 16,
              fontWeight: '900',
            },
  watchlistInline24: {
              color: COLORS.muted,
              fontSize: 10,
              fontWeight: '700',
            },
  watchlistInline25: {
                  backgroundColor: COLORS.surface,
                  borderRadius: 21,
                  borderWidth: 1,
                  borderColor: COLORS.border,
                  marginBottom: 14,
                  overflow: 'hidden',
                  shadowColor: COLORS.forestDeep,
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.065,
                  shadowRadius: 11,
                  elevation: 3,
                },
  watchlistInline26: {
                  height: 4,
                  backgroundColor: COLORS.forestBright,
                },
  watchlistInline27: { padding: 16 },
  watchlistInline28: {
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                  },
  watchlistInline29: { flex: 1, paddingRight: 9 },
  watchlistInline30: {
                        color: COLORS.text,
                        fontSize: 18,
                        fontWeight: '900',
                        letterSpacing: -0.3,
                      },
  watchlistInline31: {
                        color: COLORS.green,
                        fontSize: 13,
                        fontWeight: '800',
                        marginTop: 5,
                      },
  watchlistInline32: {
                      backgroundColor: COLORS.greenPale,
                      borderRadius: 20,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderWidth: 1,
                      borderColor: COLORS.greenBorderSoft,
                    },
  watchlistInline33: {
                        color: COLORS.green,
                        fontSize: 9,
                        fontWeight: '900',
                      },
  watchlistInline34: {
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: 7,
                      marginTop: 12,
                    },
  watchlistInline35: {
                          backgroundColor: COLORS.greenNeutral,
                          paddingHorizontal: 9,
                          paddingVertical: 6,
                          borderRadius: 8,
                        },
  watchlistInline36: { color: COLORS.greenMutedDark, fontSize: 10, fontWeight: '700' },
  watchlistInline37: {
                          backgroundColor: COLORS.greenNeutral,
                          paddingHorizontal: 9,
                          paddingVertical: 6,
                          borderRadius: 8,
                        },
  watchlistInline38: { color: COLORS.greenMutedDark, fontSize: 10, fontWeight: '700' },
  watchlistInline39: {
                    backgroundColor: COLORS.greenLightest,
                    borderRadius: 15,
                    padding: 14,
                    marginTop: 15,
                    borderWidth: 1,
                    borderColor: COLORS.greenBorderPale,
                  },
  watchlistInline40: {
                      color: COLORS.muted,
                      fontSize: 9,
                      fontWeight: '900',
                      letterSpacing: 0.8,
                    },
  watchlistInline41: {
                      color: COLORS.green,
                      fontSize: 27,
                      fontWeight: '900',
                      marginTop: 5,
                      letterSpacing: -0.6,
                    },
  watchlistInline42: {
                        color: COLORS.muted,
                        fontSize: 10,
                        marginTop: 7,
                      },
  watchlistInline43: {
                        color: COLORS.muted,
                        fontSize: 11,
                        lineHeight: 17,
                        marginTop: 7,
                      },
  watchlistInline44: {
                    marginTop: 14,
                    gap: 8,
                  },
  watchlistInline45: { flexDirection: 'row', alignItems: 'center' },
  watchlistInline46: { color: COLORS.muted, fontSize: 10, fontWeight: '800', width: 66 },
  watchlistInline47: { color: COLORS.text, fontSize: 11, fontWeight: '700', flex: 1 },
  watchlistInline48: { flexDirection: 'row', alignItems: 'center' },
  watchlistInline49: { color: COLORS.muted, fontSize: 10, fontWeight: '800', width: 66 },
  watchlistInline50: { color: COLORS.text, fontSize: 11, fontWeight: '700', flex: 1 },
  watchlistInline50Missing: { color: COLORS.amberMuted, fontSize: 11, fontWeight: '700', flex: 1 },
  watchlistInline51: { flexDirection: 'row', alignItems: 'center' },
  watchlistInline52: { color: COLORS.muted, fontSize: 10, fontWeight: '800', width: 66 },
  watchlistInline53: { color: COLORS.text, fontSize: 11, fontWeight: '700', flex: 1 },
  watchlistInline54: {
                    height: 1,
                    backgroundColor: COLORS.border,
                    marginTop: 15,
                    marginBottom: 12,
                  },
  watchlistInline55: {
                      minHeight: 43,
                      borderRadius: 12,
                      backgroundColor: COLORS.redPale,
                      borderWidth: 1,
                      borderColor: COLORS.redBorder,
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexDirection: 'row',
                    },
  watchlistInline56: {
                      color: COLORS.redMuted,
                      fontSize: 12,
                      fontWeight: '900',
                    },
  watchlistInline57: {
        backgroundColor: COLORS.greenNeutralAlt,
        borderRadius: 14,
        padding: 13,
        marginTop: 5,
        marginBottom: 12,
      },
  watchlistInline58: {
          color: COLORS.mutedStrong,
          fontSize: 10,
          lineHeight: 17,
        },

  trendChartInline01: { padding: 16 },
  trendChartInline02: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  trendChartInline03: { flex: 1 },
  trendChartInline04: {
                      backgroundColor: COLORS.greenLight,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 20,
                    },
  trendChartInline05: { color: COLORS.green, fontSize: 10, fontWeight: '800' },
  trendChartInline06: {
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    marginTop: 16,
                    marginBottom: 4,
                    gap: 14,
                  },
  trendChartInline07: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trendChartInline08: { width: 18, height: 3, backgroundColor: COLORS.green, borderRadius: 3 },
  trendChartInline09: { fontSize: 10, color: COLORS.text, fontWeight: '700' },
  trendChartInline10: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trendChartInline11: { width: 5, height: 16, backgroundColor: COLORS.greenLight, borderRadius: 3 },
  trendChartInline12: { fontSize: 10, color: COLORS.muted },
  trendChartInline13: { flexDirection: 'row', marginTop: 12 },
  trendChartInline24: {
                    fontSize: 10,
                    color: COLORS.muted,
                    marginTop: 4,
                    textAlign: 'center',
                  },
  trendChartInline25: {
                    marginTop: 18,
                    padding: 14,
                    backgroundColor: COLORS.greenLight,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: COLORS.border,
                  },
  trendChartInline26: {
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    },
  trendChartInline27: { color: COLORS.green, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  trendChartInline28: { color: COLORS.text, fontSize: 11, fontWeight: '700' },
  trendChartInline29: {
                      color: COLORS.text,
                      fontSize: 25,
                      fontWeight: '900',
                      marginTop: 9,
                    },
  trendChartInline30: { color: COLORS.muted, fontSize: 10, marginTop: 2 },
  trendChartInline31: {
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      marginTop: 14,
                      gap: 8,
                    },
  trendChartInline32: {
                          flexGrow: 1,
                          minWidth: 78,
                          backgroundColor: COLORS.surface,
                          padding: 10,
                          borderRadius: 10,
                        },
  trendChartInline33: { color: COLORS.muted, fontSize: 9, fontWeight: '800' },
  trendChartInline34: { color: COLORS.text, fontSize: 13, fontWeight: '800', marginTop: 5 },
  trendChartInline35: {
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      marginTop: 13,
                      paddingTop: 11,
                      borderTopWidth: 1,
                      borderTopColor: COLORS.border,
                    },
  trendChartInline36: { color: COLORS.text, fontSize: 11 },
  trendChartInline37: { color: COLORS.text, fontSize: 11 },
  trendChartInline38: {
                    color: COLORS.muted,
                    fontSize: 10,
                    lineHeight: 16,
                    marginTop: 12,
                  },
  trendChartInline39: { padding: 14 },
  trendChartInline40: {
                      borderTopWidth: 1,
                      borderTopColor: COLORS.border,
                      paddingTop: 12,
                      marginTop: 12,
                    },
  trendChartInline41: {
                        height: 7,
                        borderRadius: 5,
                        backgroundColor: COLORS.greenLight,
                        marginTop: 9,
                        overflow: 'hidden',
                      },
  trendChartInline42: {
                          height: 7,
                          backgroundColor: COLORS.green,
                          borderRadius: 5,
                        },
  trendChartInline43: { padding: 14 },

  agmarknetInline01: {
              marginTop: 14,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 10,
              backgroundColor: COLORS.green,
              alignItems: 'center',
            },
  agmarknetInline02: { color: COLORS.white, fontWeight: '800' },
  agmarknetInline03: {
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 8,
                marginTop: 14,
              },
  agmarknetInline04: {
                  backgroundColor: COLORS.greenLight,
                  borderRadius: 9,
                  padding: 9,
                  minWidth: 90,
                },
  agmarknetInline05: { color: COLORS.text, fontWeight: '900', fontSize: 16 },
  agmarknetInline06: {
                  backgroundColor: COLORS.greenLight,
                  borderRadius: 9,
                  padding: 9,
                  minWidth: 90,
                },
  agmarknetInline07: { color: COLORS.text, fontWeight: '900', fontSize: 16 },
  agmarknetInline08: {
                  backgroundColor: COLORS.greenLight,
                  borderRadius: 9,
                  padding: 9,
                  minWidth: 90,
                },
  agmarknetInline09: { color: COLORS.text, fontWeight: '900', fontSize: 16 },
  agmarknetInline10: { flexDirection: 'row', gap: 8, paddingVertical: 8 },
  agmarknetInline11: {
                          paddingHorizontal: 13,
                          paddingVertical: 9,
                          borderRadius: 18,
                          backgroundColor: COLORS.greenLight,
                          borderWidth: 1,
                          borderColor: COLORS.border,
                        },
  agmarknetInline12: {
                          color: COLORS.text,
                          fontSize: 11,
                          fontWeight: '800',
                        },
  agmarknetInline13: {
                    borderTopWidth: 1,
                    borderTopColor: COLORS.border,
                    paddingVertical: 12,
                  },
  agmarknetInline14: {
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  },
  agmarknetInline15: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  agmarknetInline16: {
                      color: COLORS.muted,
                      fontSize: 13,
                      fontWeight: '900',
                    },
  agmarknetInline17: {
                marginTop: 10,
                paddingTop: 12,
                borderTopWidth: 1,
                borderTopColor: COLORS.border,
              },
  agmarknetInline18: { padding: 14 },

  mamcosInline01: {
              marginTop: 14,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 10,
              backgroundColor: COLORS.green,
              alignItems: 'center',
              opacity: 1,
            },
  mamcosInline02: { color: COLORS.white, fontWeight: '800' },
  mamcosInline03: {
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 8,
                marginTop: 14,
              },
  mamcosInline04: {
                  backgroundColor: COLORS.greenLight,
                  borderRadius: 9,
                  padding: 9,
                  minWidth: 90,
                },
  mamcosInline05: { color: COLORS.text, fontWeight: '900', fontSize: 16 },
  mamcosInline06: {
                  backgroundColor: COLORS.greenLight,
                  borderRadius: 9,
                  padding: 9,
                  minWidth: 90,
                },
  mamcosInline07: { color: COLORS.text, fontWeight: '900', fontSize: 16 },
  mamcosInline08: { flexDirection: 'row', gap: 8, paddingVertical: 8 },
  mamcosInline09: {
                          paddingHorizontal: 13,
                          paddingVertical: 9,
                          borderRadius: 18,
                          backgroundColor: COLORS.greenLight,
                          borderWidth: 1,
                          borderColor: COLORS.border,
                        },
  mamcosInline10: {
                          color: COLORS.text,
                          fontSize: 11,
                          fontWeight: '800',
                        },
  mamcosInline11: { flexDirection: 'row', gap: 8, paddingVertical: 8 },
  mamcosInline12: {
                          paddingHorizontal: 13,
                          paddingVertical: 9,
                          borderRadius: 18,
                          backgroundColor: COLORS.greenLight,
                          borderWidth: 1,
                          borderColor: COLORS.border,
                        },
  mamcosInline13: {
                          color: COLORS.text,
                          fontSize: 11,
                          fontWeight: '800',
                        },
  mamcosInline14: {
                    borderTopWidth: 1,
                    borderTopColor: COLORS.border,
                    paddingVertical: 12,
                  },
  mamcosInline15: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  mamcosInline16: {
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginTop: 9,
                  },
  mamcosInline17: {
                        flex: 1,
                        minWidth: 90,
                        backgroundColor: COLORS.greenLight,
                        borderRadius: 9,
                        padding: 9,
                      },
  mamcosInline18: { color: COLORS.text, fontWeight: '900', fontSize: 15 },
  mamcosInline19: {
                      flex: 1,
                      minWidth: 90,
                      backgroundColor: COLORS.greenLight,
                      borderRadius: 9,
                      padding: 9,
                    },
  mamcosInline20: { color: COLORS.text, fontWeight: '900', fontSize: 15 },
  mamcosInline21: {
                marginTop: 10,
                paddingTop: 12,
                borderTopWidth: 1,
                borderTopColor: COLORS.border,
              },

  remainingInline01: { flex: 1 },
  remainingInline02: {
    alignSelf: 'flex-start',
    marginTop: -4,
    marginBottom: 12,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: COLORS.blueLight,
    borderWidth: 1,
    borderColor: COLORS.unsavedBorder,
    opacity: 1,
                      },
  remainingInline03: {
    color: COLORS.blue,
    fontWeight: '800',
    fontSize: 12,
                      },
  remainingInline04: { padding: 14 },
  remainingInline05: {
              borderWidth: 1,
              borderColor: COLORS.border,
              borderRadius: 10,
              marginTop: 5,
              overflow: 'hidden',
            },
  remainingInline06: {
                      padding: 12,
                      borderBottomWidth: 1,
                      borderBottomColor: COLORS.border,
                    },
  remainingInline07: { color: COLORS.text },
  remainingInline08: { padding: 12, color: COLORS.muted },
  remainingInline09: {
              borderWidth: 1,
              borderColor: COLORS.border,
              borderRadius: 10,
              marginTop: 5,
              overflow: 'hidden',
            },
  remainingInline10: {
                      padding: 12,
                      borderBottomWidth: 1,
                      borderBottomColor: COLORS.border,
                    },
  remainingInline11: { color: COLORS.text },
  remainingInline12: { padding: 12, color: COLORS.muted },
  remainingInline13: { padding: 14 },
  remainingInline14: {
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
            },
  remainingInline15: { flex: 1 },
  remainingInline16: {
                backgroundColor: COLORS.amberPale,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 20,
              },
  remainingInline17: { color: COLORS.amberStrong, fontSize: 10, fontWeight: '800' },
  remainingInline18: { paddingVertical: 22, alignItems: 'center' },
  remainingInline19: { marginTop: 12 },
  remainingInline20: {
                    alignSelf: 'flex-start',
                    marginTop: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 10,
                    backgroundColor: COLORS.greenLight,
                  },
  remainingInline21: { color: COLORS.green, fontWeight: '800' },
  remainingInline22: { color: COLORS.text, fontSize: 12, fontWeight: '700', marginTop: 12 },
  remainingInline23: {
                      borderTopWidth: 1,
                      borderTopColor: COLORS.border,
                      paddingTop: 12,
                      marginTop: 12,
                    },
  remainingInline24: {
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    },
  remainingInline25: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  remainingInline26: { color: COLORS.green, fontSize: 16, fontWeight: '900' },
  remainingInline27: {
                    marginTop: 14,
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: COLORS.greenLight,
                  },
  remainingInline28: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  remainingInline29: {
                  marginTop: 14,
                  paddingTop: 12,
                  borderTopWidth: 1,
                  borderTopColor: COLORS.border,
                },

  
});

const finalOverrides = StyleSheet.create({
  mutedText: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  // Responsive six-item bottom navigation.
  bottomNav: {
    width: '100%',
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    paddingTop: 6,
    paddingBottom: 6,
    minHeight: 68,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    elevation: 12,
  },
  navItem: {
    flex: 1,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 54,
    paddingHorizontal: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  navItemActive: {
    backgroundColor: COLORS.greenLight,
    borderWidth: 1,
    borderColor: COLORS.greenBorder,
  },
  navSymbol: {
    color: COLORS.muted,
    fontSize: 19,
    lineHeight: 23,
    fontWeight: '800',
    textAlign: 'center',
  },
  navSymbolActive: {
    color: COLORS.green,
    fontSize: 21,
  },
  navLabel: {
    color: COLORS.muted,
    fontSize: 8,
    lineHeight: 12,
    fontWeight: '700',
    marginTop: 3,
    textAlign: 'center',
  },
  navLabelActive: {
    color: COLORS.green,
    fontWeight: '900',
  },
  navIndicator: {
    width: 15,
    height: 3,
    borderRadius: 3,
    backgroundColor: COLORS.green,
    marginTop: 3,
  },

  // Watchlist action is now contained within each price card.
  saveAction: {
    alignSelf: 'flex-end',
    minWidth: 0,
    minHeight: 36,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.greenLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
  },
  saveActionSaved: {
    backgroundColor: COLORS.green,
    borderColor: COLORS.green,
  },
  saveActionDisabled: {
    opacity: 0.5,
  },
  saveActionText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '900',
    textAlign: 'center',
  },
  saveActionTextSaved: {
    color: COLORS.surface,
  },

});

const homeRedesignStyles = StyleSheet.create({
  homeV2Header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingTop: 4,
  },
  homeV2Brand: {
    color: COLORS.green,
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 1.8,
  },
  homeV2Tagline: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginTop: 3,
  },
  homeV2BrandMark: {
    width: 43,
    height: 43,
    borderRadius: 15,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.greenBorder,
  },
  homeV2BrandMarkText: {
    color: COLORS.green,
    fontSize: 23,
    fontWeight: '900',
  },
  homeV2Hero: {
    backgroundColor: COLORS.forestDeep,
    borderRadius: 24,
    padding: 22,
    marginBottom: 26,
    overflow: 'hidden',
  },
  homeV2Eyebrow: {
    color: COLORS.greenTextLight,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 13,
  },
  homeV2HeroTitle: {
    color: COLORS.white,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: '900',
    marginBottom: 11,
  },
  homeV2HeroDescription: {
    color: COLORS.greenTextBright,
    fontSize: 13,
    lineHeight: 21,
    marginBottom: 20,
  },
  homeV2HeroButton: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.amberBright,
    borderRadius: 13,
    paddingHorizontal: 17,
    paddingVertical: 13,
    minHeight: 46,
    justifyContent: 'center',
  },
  homeV2HeroButtonText: {
    color: COLORS.forestDeep,
    fontSize: 12,
    fontWeight: '900',
  },
  homeV2HeroFootnote: {
    color: COLORS.greenTextLight,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 15,
  },
  homeV2SectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  homeV2SectionTitleGroup: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  homeV2SectionTitle: {
    color: COLORS.text,
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '900',
  },
  homeV2SectionSubtitle: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 4,
  },
  homeV2Refresh: {
    minHeight: 40,
    paddingHorizontal: 11,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: COLORS.greenLight,
  },
  homeV2RefreshText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '800',
  },
  homeV2Loading: {
    backgroundColor: COLORS.glassSurface,
    borderRadius: 18,
    padding: 25,
    alignItems: 'center',
  },
  homeV2LoadingText: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 12,
  },
  homeV2PriceNote: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 7,
    marginBottom: 27,
  },
  homeV2ExploreHeader: {
    marginBottom: 15,
  },
  homeV2ShortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 23,
  },
  homeV2Shortcut: {
    width: '49%',
    minWidth: 0,
    minHeight: 145,
    backgroundColor: COLORS.glassSurface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: 18,
    padding: 13,
    marginBottom: 10,
  },
  homeV2ShortcutIcon: {
    width: 35,
    height: 35,
    borderRadius: 12,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 11,
  },
  homeV2ShortcutSymbol: {
    color: COLORS.green,
    fontSize: 20,
    fontWeight: '800',
  },
  homeV2ShortcutTitle: {
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '900',
  },
  homeV2ShortcutDetail: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
    flexGrow: 1,
  },
  homeV2ShortcutArrow: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: '800',
    marginTop: 10,
  },
  homeV2Notice: {
    backgroundColor: COLORS.greenLight,
    borderWidth: 1,
    borderColor: COLORS.greenBorder,
    borderRadius: 17,
    padding: 16,
    marginBottom: 10,
  },
  homeV2NoticeTitle: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: '900',
  },
  homeV2NoticeText: {
    color: COLORS.mutedStrong,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 7,
  },
});



const terraTechStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    width: '100%',
    backgroundColor: COLORS.background,
  },
  app: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: COLORS.background,
  },
  scroll: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'stretch',
    paddingHorizontal: 18,
    paddingTop: 13,
    paddingBottom: 20,
  },

  terraHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 19,
  },
  terraBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  terraBrandMark: {
    width: 39,
    height: 39,
    borderRadius: 13,
    backgroundColor: COLORS.forestDeep,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  terraBrandMarkText: {
    color: COLORS.amberBright,
    fontSize: 22,
    fontWeight: '900',
  },
  terraBrand: {
    color: COLORS.forestDeep,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  terraTagline: {
    color: COLORS.muted,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 3,
  },
  terraOnlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.greenLight,
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  terraStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.green,
    marginRight: 6,
  },
  terraOnlineText: {
    color: COLORS.green,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.5,
  },

  terraHero: {
    backgroundColor: COLORS.forestDeep,
    borderRadius: 25,
    padding: 20,
    marginBottom: 27,
    overflow: 'hidden',
  },
  terraHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 17,
  },
  terraEyebrow: {
    color: COLORS.amberBright,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  terraHeroIndex: {
    color: COLORS.greenTextLight,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  terraHeroTitle: {
    color: COLORS.white,
    fontSize: 34,
    lineHeight: 39,
    fontWeight: '900',
    letterSpacing: -1.1,
  },
  terraHeroDescription: {
    color: COLORS.greenTextBright,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 12,
    maxWidth: 300,
  },
  terraFieldVisual: {
    minHeight: 115,
    marginTop: 20,
    marginBottom: 18,
    borderRadius: 17,
    backgroundColor: COLORS.glassSurface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  terraFieldCircleOuter: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1,
    borderColor: COLORS.greenTextLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  terraFieldCircleMiddle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    borderColor: COLORS.greenTextBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  terraFieldCircleInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  terraFieldSymbol: {
    color: COLORS.amberBright,
    fontSize: 29,
    fontWeight: '900',
  },
  terraFieldCopy: {
    flex: 1,
    minWidth: 0,
  },
  terraFieldKicker: {
    color: COLORS.amberBright,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  terraFieldHeading: {
    color: COLORS.white,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '900',
    marginTop: 6,
  },
  terraFieldCaption: {
    color: COLORS.greenTextLight,
    fontSize: 9,
    lineHeight: 14,
    marginTop: 4,
  },
  terraHeroButton: {
    minHeight: 47,
    borderRadius: 13,
    backgroundColor: COLORS.amberBright,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
  },
  terraHeroButtonText: {
    color: COLORS.forestDeep,
    fontSize: 12,
    fontWeight: '900',
  },
  terraHeroButtonArrow: {
    color: COLORS.forestDeep,
    fontSize: 19,
    fontWeight: '900',
  },
  terraHeroFootnote: {
    color: COLORS.greenTextLight,
    fontSize: 9,
    lineHeight: 14,
    marginTop: 12,
  },

  terraSectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  terraEyebrowLight: {
    color: COLORS.green,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginBottom: 5,
  },
  terraSectionTitle: {
    color: COLORS.forestDeep,
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  terraSectionSubtitle: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },
  terraRefreshButton: {
    minHeight: 37,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: COLORS.greenLight,
    paddingHorizontal: 11,
  },
  terraRefreshSymbol: {
    color: COLORS.green,
    fontSize: 16,
    fontWeight: '900',
    marginRight: 5,
  },
  terraRefreshText: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: '900',
  },
  terraLoadingCard: {
    minHeight: 115,
    borderRadius: 17,
    backgroundColor: COLORS.glassSurface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  terraLoadingText: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 10,
  },
  terraDataNote: {
    color: COLORS.muted,
    fontSize: 9,
    lineHeight: 15,
    marginTop: 7,
    marginBottom: 27,
  },

  terraExploreHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  terraExploreCount: {
    color: COLORS.muted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  terraShortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 19,
  },
  terraShortcut: {
    width: '48.5%',
    minHeight: 145,
    backgroundColor: COLORS.glassSurface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: 17,
    padding: 13,
    marginBottom: 10,
  },
  terraShortcutTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  terraShortcutNumber: {
    color: COLORS.muted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  terraShortcutSymbol: {
    color: COLORS.green,
    fontSize: 22,
    fontWeight: '900',
  },
  terraShortcutTitle: {
    color: COLORS.forestDeep,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '900',
  },
  terraShortcutDetail: {
    color: COLORS.muted,
    fontSize: 9,
    lineHeight: 14,
    marginTop: 4,
    flexGrow: 1,
  },
  terraShortcutArrow: {
    color: COLORS.green,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginTop: 11,
  },
  terraNotice: {
    flexDirection: 'row',
    backgroundColor: COLORS.greenLight,
    borderWidth: 1,
    borderColor: COLORS.greenBorder,
    borderRadius: 16,
    padding: 13,
    marginBottom: 8,
  },
  terraNoticeMark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  terraNoticeMarkText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '900',
  },
  terraNoticeCopy: {
    flex: 1,
    minWidth: 0,
  },
  terraNoticeTitle: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '900',
  },
  terraNoticeText: {
    color: COLORS.mutedStrong,
    fontSize: 9,
    lineHeight: 15,
    marginTop: 5,
  },

  bottomNav: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    minHeight: 69,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 5,
    paddingTop: 7,
    paddingBottom: 7,
    marginTop: 5,
    marginBottom: 7,
    backgroundColor: COLORS.forestDeep,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    elevation: 12,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  navItem: {
    flex: 1,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 52,
    paddingHorizontal: 0,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navItemActive: {
    backgroundColor: COLORS.green,
    borderWidth: 1,
    borderColor: COLORS.greenTextLight,
  },
  navSymbol: {
    color: COLORS.greenTextLight,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  navSymbolActive: {
    color: COLORS.amberBright,
    fontSize: 19,
    fontWeight: '900',
  },
  navLabel: {
    color: COLORS.greenTextLight,
    fontSize: 8,
    lineHeight: 11,
    marginTop: 3,
    fontWeight: '700',
    textAlign: 'center',
  },
  navLabelActive: {
    color: COLORS.white,
    fontWeight: '900',
    fontSize: 8,
  },
  navIndicator: {
    display: 'none',
  },
  footer: {
    textAlign: 'center',
    color: COLORS.muted,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 15,
    marginBottom: 5,
  },
});


// KRUSHIK AI — unified TerraTech-inspired application presentation.
// Shared layout and surfaces are centralized here; screen logic is untouched.
const unifiedTerraStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    width: '100%',
    backgroundColor: COLORS.background,
  },
  app: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: COLORS.background,
    overflow: 'hidden',
  },
  scroll: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    width: '100%',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 24,
    alignSelf: 'stretch',
  },

  // Consistent editorial hierarchy across all app sections.
  sectionTitle: {
    marginTop: 8,
    marginBottom: 17,
  },
  sectionHeading: {
    color: COLORS.text,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.45,
  },
  sectionSubtitle: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 6,
  },

  // Shared warm, softly elevated surfaces.
  contentCard: {
    backgroundColor: COLORS.glassSurface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: 22,
    padding: 16,
    marginTop: 6,
    marginBottom: 15,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.055,
    shadowRadius: 13,
    elevation: 2,
  },
  snapshotCard: {
    backgroundColor: COLORS.glassSurface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: 22,
    marginBottom: 22,
    paddingHorizontal: 12,
    paddingVertical: 7,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  priceCard: {
    backgroundColor: COLORS.glassSurface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: 22,
    padding: 17,
    marginHorizontal: 8,
    marginBottom: 14,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.065,
    shadowRadius: 13,
    elevation: 3,
  },
  quickCard: {
    width: '48%',
    minHeight: 126,
    backgroundColor: COLORS.glassSurface,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    padding: 16,
    marginBottom: 12,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 11,
    elevation: 2,
  },

  // Search and filtering controls.
  searchBox: {
    minHeight: 54,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.greenBorder,
    borderRadius: 17,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    marginTop: 6,
    marginBottom: 18,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.035,
    shadowRadius: 8,
    elevation: 1,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    paddingVertical: 8,
    minWidth: 0,
  },
  filterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 13,
  },
  filterLabel: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },

  // Notices and empty states.
  noticeCard: {
    backgroundColor: COLORS.amberLight,
    borderWidth: 1,
    borderColor: COLORS.amberSoft,
    borderRadius: 19,
    padding: 16,
    marginBottom: 16,
  },
  noticeTitle: {
    color: COLORS.amber,
    fontSize: 13,
    fontWeight: '900',
  },
  noticeText: {
    color: COLORS.greenTextBrown,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 6,
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 29,
  },
  emptyIcon: {
    width: 51,
    height: 51,
    borderRadius: 18,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 13,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  emptyDescription: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 7,
    maxWidth: 290,
  },

  // One attached navigation bar, sized to the same app viewport.
  bottomNav: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    minHeight: 70,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 6,
    marginTop: 0,
    marginBottom: 0,
    backgroundColor: COLORS.forestDeep,
    borderTopWidth: 1,
    borderTopColor: COLORS.glassBorder,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    elevation: 12,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.13,
    shadowRadius: 12,
  },
  navItem: {
    flex: 1,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 53,
    paddingHorizontal: 0,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navItemActive: {
    backgroundColor: COLORS.green,
    borderWidth: 1,
    borderColor: COLORS.greenTextLight,
  },
  navSymbol: {
    color: COLORS.greenTextLight,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  navSymbolActive: {
    color: COLORS.forestBright,
    fontSize: 20,
    fontWeight: '900',
  },
  navLabel: {
    color: COLORS.greenTextLight,
    fontSize: 8,
    lineHeight: 11,
    marginTop: 3,
    fontWeight: '700',
    textAlign: 'center',
  },
  navLabelActive: {
    color: COLORS.white,
    fontWeight: '900',
    fontSize: 8,
  },
  navIndicator: {
    display: 'none',
  },
});


// Final responsive app frame and navigation.
// This layer intentionally wins over all earlier duplicate style definitions.
const finalResponsiveNavigationStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },

  app: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    minHeight: 0,
    alignSelf: 'center',
    flexDirection: 'column',
    backgroundColor: COLORS.background,
    overflow: 'hidden',
  },

  scroll: {
    flex: 1,
    width: '100%',
    minHeight: 0,
  },

  scrollContent: {
    width: '100%',
    alignSelf: 'stretch',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 20,
  },

  bottomNav: {
    width: 'auto',
    alignSelf: 'stretch',
    flexShrink: 0,
    minHeight: 72,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginHorizontal: 14,
    marginTop: 0,
    marginBottom: 12,
    paddingHorizontal: 5,
    paddingVertical: 7,
    backgroundColor: COLORS.forestDeep,
    borderRadius: 18,
    borderTopWidth: 0,
    elevation: 8,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
  },

  navItem: {
    flex: 1,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    height: 56,
    marginHorizontal: 1,
    paddingHorizontal: 1,
    paddingVertical: 5,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  navItemActive: {
    backgroundColor: COLORS.accent,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },

  navSymbol: {
    width: '100%',
    height: 24,
    lineHeight: 24,
    color: COLORS.greenTextLight,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    textAlignVertical: 'center',
  },

  navSymbolActive: {
    color: COLORS.accentText,
    fontSize: 20,
    fontWeight: '900',
  },

  navLabel: {
    width: '100%',
    color: COLORS.greenTextLight,
    fontSize: 9,
    lineHeight: 13,
    marginTop: 2,
    fontWeight: '700',
    textAlign: 'center',
    includeFontPadding: false,
  },

  navLabelActive: {
    color: COLORS.accentText,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: '900',
    textAlign: 'center',
    includeFontPadding: false,
  },

  navIndicator: {
    display: 'none',
  },
});

const mandiRedesignStyles = StyleSheet.create({
  mandiHero: {

    backgroundColor: COLORS.forestDeep,
    borderRadius: 26,
    padding: 22,
    marginBottom: 16,
    overflow: 'hidden',
  },
  mandiEyebrow: {
    color: COLORS.accent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.3,
    marginBottom: 10,
  },
  mandiTitle: {

    color: COLORS.surface,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  mandiSubtitle: {

    color: COLORS.glassSurface,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    maxWidth: 320,
  },
  mandiHeroBottom: {

    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 20,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  mandiHeroNumber: {

    color: COLORS.surface,
    fontSize: 23,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  mandiHeroCaption: {
    color: '#C8D1C1',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 3,
  },
  mandiHeroDivider: {
    width: 1,
    height: 32,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginHorizontal: 17,
  },
  mandiRefresh: {
    marginLeft: 'auto',
    backgroundColor: COLORS.accent,
    borderRadius: 13,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  mandiRefreshText: {
    color: COLORS.accentText,
    fontSize: 11,
    fontWeight: '900',
  },
  mandiSearchBox: {

    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: 17,
    paddingHorizontal: 15,
    marginBottom: 20,
  },
  mandiSearchIcon: {
    color: COLORS.green,
    fontSize: 22,
    marginRight: 9,
  },
  mandiSearchInput: {
    flex: 1,
    minWidth: 0,
    color: COLORS.text,
    fontSize: 12,
    paddingVertical: 11,
  },
  mandiClear: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '800',
    paddingLeft: 8,
  },
  mandiResultsHeader: {

    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginBottom: 14,
  },
  mandiSectionLabel: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  mandiResultsTitle: {

    color: COLORS.text,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 4,
    letterSpacing: -0.4,
  },
  mandiResultsCount: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '700',
    paddingBottom: 3,
  },
  mandiMarketPanel: {

    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: 23,
    marginBottom: 16,
    paddingHorizontal: 15,
    paddingTop: 16,
    overflow: 'hidden',
  },
  mandiMarketPanelHeader: {

    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 15,
  },
  mandiMarketIcon: {

    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: COLORS.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  mandiMarketIconText: {
    color: COLORS.accentText,
    fontSize: 21,
    fontWeight: '900',
  },
  mandiMarketHeading: {
    flex: 1,
    minWidth: 0,
  },
  mandiPanelCommodity: {
    color: COLORS.accentText,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  mandiPanelMarket: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '900',
    marginTop: 2,
  },
  mandiPanelLocation: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 2,
  },
  mandiPanelCount: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 48,
    height: 43,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    paddingHorizontal: 6,
  },
  mandiPanelCountNumber: {
    color: COLORS.green,
    fontSize: 15,
    fontWeight: '900',
  },
  mandiPanelCountLabel: {
    color: COLORS.muted,
    fontSize: 7,
    fontWeight: '900',
    marginTop: 1,
  },
  mandiTableHeader: {

    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    marginHorizontal: -15,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  mandiTableHeading: {
    color: COLORS.muted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.65,
  },
  mandiVarietyRow: {

    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    paddingTop: 15,
    paddingBottom: 13,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder,
  },
  mandiLastVarietyRow: {
    borderBottomWidth: 0,
  },
  mandiVarietyNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  mandiVarietyName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '900',
  },
  mandiVerifiedPill: {
    backgroundColor: COLORS.accentLight,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    marginLeft: 7,
  },
  mandiVerifiedPillText: {
    color: COLORS.accentText,
    fontSize: 7,
    fontWeight: '900',
  },
  mandiVarietyMain: {

    flex: 1,
    minWidth: 0,
    paddingRight: 10,
  },
  mandiVarietySource: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: '800',
    marginTop: 4,
  },
  mandiVarietyDate: {
    color: COLORS.muted,
    fontSize: 9,
    marginTop: 2,
  },
  mandiVarietyPriceBlock: {

    alignItems: 'flex-end',
    minWidth: 108,
    maxWidth: '43%',
    marginTop: 0,
    minHeight: 0,
    justifyContent: 'flex-start',
  },
  mandiVarietyPrice: {

    color: COLORS.green,
    fontSize: 21,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  mandiVarietyRange: {
    color: COLORS.text,
    fontSize: 9,
    fontWeight: '700',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  mandiVarietyRangeLabel: {
    color: COLORS.muted,
    fontSize: 7,
    fontWeight: '800',
    marginTop: 1,
  },
  mandiVarietyFooter: {

    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginTop: 13,
  },
  mandiUnitText: {
    color: COLORS.muted,
    fontSize: 9,
    flex: 1,
    paddingRight: 8,
  },
  mandiSaveAction: {
    backgroundColor: COLORS.accentLight,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  mandiSaveActionSaved: {
    backgroundColor: COLORS.forestDeep,
  },
  mandiSaveActionDisabled: {
    opacity: 0.45,
  },
  mandiSaveActionText: {
    color: COLORS.accentText,
    fontSize: 9,
    fontWeight: '900',
  },
  mandiSaveActionTextSaved: {
    color: '#FFFEFA',
  },
  mandiPanelFoot: {

    backgroundColor: COLORS.background,
    marginHorizontal: -15,
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  mandiPanelFootText: {
    color: COLORS.muted,
    fontSize: 9,
    lineHeight: 14,
  },
  mandiEmptyCard: {

    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
  },
  mandiEmptyTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
  },
  mandiEmptyText: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 7,
  },
  mandiResetButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginTop: 13,
  },
  mandiResetText: {
    color: COLORS.accentText,
    fontSize: 10,
    fontWeight: '900',
  },
});

const watchlistCompactStyles = StyleSheet.create({
  watchlistCompactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
    gap: 12,
  },
  watchlistCompactHeading: {
    flex: 1,
    minWidth: 0,
  },
  watchlistCompactEyebrow: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  watchlistCompactTitle: {
    color: COLORS.text,
    fontSize: 27,
    fontWeight: '900',
    marginTop: 5,
  },
  watchlistCompactSubtitle: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  watchlistCompactCount: {
    minWidth: 62,
    minHeight: 62,
    borderRadius: 16,
    backgroundColor: COLORS.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  watchlistCompactCountNumber: {
    color: COLORS.accentText,
    fontSize: 23,
    fontWeight: '900',
  },
  watchlistCompactCountLabel: {
    color: COLORS.accentText,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginTop: 1,
  },
  watchlistCompactList: {
    marginBottom: 12,
  },
  watchlistCompactListHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  watchlistCompactListTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '900',
  },
  watchlistCompactListCount: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '900',
  },
  watchlistCompactCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    marginBottom: 9,
  },
  watchlistCompactMain: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  watchlistCompactNameBlock: {
    flex: 1,
    minWidth: 0,
  },
  watchlistCompactCommodity: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '900',
  },
  watchlistCompactMarket: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 3,
  },
  watchlistCompactDetails: {
    color: COLORS.muted,
    fontSize: 9,
    marginTop: 4,
  },
  watchlistCompactPriceBlock: {
    alignItems: 'flex-end',
    maxWidth: '46%',
  },
  watchlistCompactPriceLabel: {
    color: COLORS.muted,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  watchlistCompactPrice: {
    color: COLORS.green,
    fontSize: 19,
    fontWeight: '900',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  watchlistCompactUnavailable: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 5,
  },
  watchlistCompactUnit: {
    color: COLORS.muted,
    fontSize: 8,
    marginTop: 2,
    textAlign: 'right',
  },
  watchlistCompactFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    marginTop: 10,
    paddingTop: 8,
  },
  watchlistCompactDate: {
    color: COLORS.muted,
    fontSize: 9,
    flex: 1,
  },
  watchlistCompactRemove: {
    backgroundColor: COLORS.redPale,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  watchlistCompactRemoveText: {
    color: COLORS.redMuted,
    fontSize: 9,
    fontWeight: '900',
  },
  watchlistCompactEmpty: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 22,
    alignItems: 'center',
    marginBottom: 12,
  },
  watchlistCompactHeart: {
    color: COLORS.green,
    fontSize: 30,
    marginBottom: 7,
  },
  watchlistCompactEmptyTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  watchlistCompactEmptyText: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 6,
  },
  watchlistCompactDisclosure: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    padding: 11,
    marginTop: 4,
  },
  watchlistCompactDisclosureText: {
    color: COLORS.muted,
    fontSize: 9,
    lineHeight: 14,
  },
});

const homeMobileFitStyles = StyleSheet.create({
  terraHeader: {
    flexWrap: 'wrap',
  },
  terraBrandRow: {
    flexShrink: 1,
    minWidth: 0,
  },
  terraBrand: {
    fontSize: 15,
  },
  terraOnlinePill: {
    flexShrink: 0,
    paddingHorizontal: 7,
  },
  terraOnlineText: {
    fontSize: 6,
  },
  terraHero: {
    padding: 18,
    borderRadius: 22,
  },
  terraHeroTop: {
    flexWrap: 'wrap',
    rowGap: 5,
  },
  terraHeroTitle: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.8,
  },
  terraHeroDescription: {
    maxWidth: '100%',
  },
  terraFieldVisual: {
    minHeight: 100,
    paddingHorizontal: 10,
  },
  terraFieldCircleOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    flexShrink: 0,
    marginRight: 10,
  },
  terraFieldCircleMiddle: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  terraFieldCircleInner: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  terraFieldSymbol: {
    fontSize: 24,
  },
  terraFieldCopy: {
    flex: 1,
    minWidth: 0,
  },
  terraFieldHeading: {
    fontSize: 13,
    lineHeight: 18,
  },
  terraHeroButton: {
    backgroundColor: COLORS.accent,
  },
  terraHeroButtonText: {
    color: COLORS.accentText,
  },
  terraHeroButtonArrow: {
    color: COLORS.accentText,
  },
  terraSectionHeading: {
    alignItems: 'flex-start',
  },
  terraShortcut: {
    width: '48%',
    minHeight: 138,
    padding: 12,
  },
  terraShortcutTitle: {
    fontSize: 12,
    lineHeight: 17,
  },
  terraNoticeCopy: {
    flex: 1,
    minWidth: 0,
  },
});



// Shared KRUSHIK AI app shell. Kept separate from individual screen styles.
const sharedAppShellStyles = StyleSheet.create({
  sharedHeader: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 11,
    backgroundColor: COLORS.forestDeep,
  },
  sharedHeaderBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  sharedHeaderMark: {
    width: 39,
    height: 39,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.accent,
    marginRight: 10,
  },
  sharedHeaderMarkText: {
    color: COLORS.accentText,
    fontSize: 22,
    fontWeight: '900',
  },
  sharedHeaderBrandCopy: {
    flexShrink: 1,
    minWidth: 0,
  },
  sharedHeaderBrandName: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  sharedHeaderTagline: {
    color: COLORS.greenTextLight,
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 3,
  },
  sharedHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    columnGap: 8,
  },
  sharedHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 7,
  },
  sharedHeaderAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sharedHeaderActionText: {
    color: COLORS.accentText,
    fontSize: 19,
    fontWeight: '800',
  },
  sharedHeaderSection: {
    flexShrink: 0,
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
  },
  sharedHeaderSectionText: {
    color: COLORS.accentText,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  footer: {
    width: '100%',
    textAlign: 'center',
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 24,
    marginBottom: 12,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
});


const forecastEnhancementStyles = StyleSheet.create({
  forecastHorizonPanel: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 14,
    marginTop: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  forecastPanelTitle: {
    color: COLORS.forestDeep,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 10,
  },
  forecastHorizonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  forecastHorizonUnavailable: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  forecastHorizonUnavailableText: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: '600',
  },
  forecastHorizonActive: {
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.accent,
  },
  forecastHorizonActiveText: {
    color: COLORS.accentText,
    fontSize: 11,
    fontWeight: '800',
  },
  forecastSupportNote: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 10,
  },
  forecastComparison: {
    marginTop: 14,
    marginBottom: 8,
    padding: 12,
    borderRadius: 13,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  forecastComparisonLabel: {
    color: COLORS.forestDeep,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  forecastBarTrack: {
    height: 9,
    borderRadius: 8,
    backgroundColor: COLORS.border,
    overflow: 'hidden',
    marginBottom: 10,
  },
  forecastBarActual: {
    height: 9,
    borderRadius: 8,
    backgroundColor: COLORS.forestDeep,
  },
  forecastBarPrediction: {
    height: 9,
    borderRadius: 8,
    backgroundColor: COLORS.accent,
  },
  forecastChangeText: {
    color: COLORS.forestDeep,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 2,
  },
  forecastShareButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: 13,
    paddingHorizontal: 16,
    marginTop: 12,
    marginBottom: 12,
    backgroundColor: COLORS.forestDeep,
  },
  forecastShareButtonText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
  },
});


// Final coordinated TerraTech-inspired responsive layout corrections.
const premiumLayoutCorrectionStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    width: '100%',
    backgroundColor: COLORS.background,
  },
  app: {
    flex: 1,
    width: '100%',
    maxWidth: 1180,
    minHeight: 0,
    alignSelf: 'center',
    flexDirection: 'column',
    backgroundColor: COLORS.background,
    overflow: 'hidden',
  },
  scroll: {
    flex: 1,
    width: '100%',
    minHeight: 0,
  },
  scrollContent: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 920,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 30,
  },
  sharedHeader: {
    width: '96%',
    maxWidth: 920,
    alignSelf: 'center',
    flexShrink: 0,
    marginHorizontal: 0,
    marginTop: 10,
    marginBottom: 4,
    minHeight: 82,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: COLORS.forestDeep,
    elevation: 5,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
  },
  sharedHeaderMark: {
    width: 46,
    height: 46,
    borderRadius: 16,
  },
  sharedHeaderBrandName: {
    fontSize: 17,
    letterSpacing: 1.2,
  },
  sharedHeaderTagline: {
    fontSize: 8,
    letterSpacing: 1,
  },
  sharedHeaderSection: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 22,
  },
  contentCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 17,
    marginTop: 6,
    marginBottom: 15,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 10,
    elevation: 2,
  },
  mutedText: {
    color: COLORS.mutedStrong,
    fontSize: 12,
    lineHeight: 19,
  },
  noticeText: {
    color: COLORS.greenTextDark,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 6,
  },
  terraHero: {
    width: '100%',
    alignSelf: 'stretch',
    padding: 22,
    marginBottom: 24,
    borderRadius: 26,
    backgroundColor: COLORS.forestDeep,
    overflow: 'hidden',
  },
  terraHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 7,
    marginBottom: 18,
  },
  terraEyebrow: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.8,
  },
  terraHeroIndex: {
    color: COLORS.greenTextLight,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  terraHeroTitle: {
    color: COLORS.white,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '800',
    letterSpacing: -1.1,
    marginBottom: 12,
  },
  terraHeroDescription: {
    color: COLORS.greenTextLight,
    fontSize: 14,
    lineHeight: 21,
    maxWidth: '100%',
    marginBottom: 16,
  },
  terraFieldVisual: {
    width: '100%',
    minHeight: 104,
    height: 'auto',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 14,
    marginTop: 8,
    marginBottom: 16,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  terraFieldCircleOuter: {
    flexShrink: 0,
    marginRight: 14,
    backgroundColor: COLORS.accent,
  },
  terraFieldCopy: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  terraFieldKicker: {
    color: COLORS.accent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginBottom: 5,
  },
  terraFieldHeading: {
    color: COLORS.white,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
  },
  terraFieldCaption: {
    color: COLORS.greenTextLight,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  terraHeroButton: {
    width: '100%',
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 17,
    paddingVertical: 13,
    marginTop: 2,
    borderRadius: 16,
    backgroundColor: COLORS.accent,
  },
  terraHeroButtonText: {
    color: COLORS.accentText,
    fontSize: 14,
    fontWeight: '900',
  },
  terraHeroButtonArrow: {
    color: COLORS.accentText,
    fontSize: 22,
    fontWeight: '800',
  },
  terraHeroFootnote: {
    color: COLORS.greenTextLight,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 12,
  },
  terraSectionHeading: {
    width: '100%',
    marginTop: 4,
    marginBottom: 14,
  },
  bottomNav: {
    width: '94%',
    maxWidth: 720,
    alignSelf: 'center',
    flexShrink: 0,
    minHeight: 74,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginHorizontal: 0,
    marginTop: 0,
    marginBottom: 8,
    paddingHorizontal: 5,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: COLORS.forestDeep,
    elevation: 8,
    shadowColor: COLORS.forestDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
  },
});

// ======================================================
// KRUSHIK AI — RESPONSIVE APP STYLES
// Mobile-first layout and spacing corrections
// ======================================================

const responsiveAppStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    width: '100%',
    backgroundColor: '#E7EEE1',
  },

  app: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    minHeight: 0,
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: COLORS.background,
  },

  scroll: {
    flex: 1,
    width: '100%',
    minHeight: 0,
  },

  scrollContent: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 22,
  },

  // HEADER
  sharedHeader: {
    width: '94%',
    maxWidth: 406,
    minHeight: 68,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginTop: 8,
    marginBottom: 5,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: COLORS.forestDeep,
    shadowColor: COLORS.forestShadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 6,
  },

  sharedHeaderBrand: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },

  sharedHeaderMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    flexShrink: 0,
    marginRight: 9,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },

  sharedHeaderBrandCopy: {
    flexShrink: 1,
    minWidth: 0,
  },

  sharedHeaderBrandName: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.7,
  },

  sharedHeaderTagline: {
    color: COLORS.greenTextLight,
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 0.45,
    marginTop: 2,
  },

  sharedHeaderRight: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 6,
    marginLeft: 8,
  },

  sharedHeaderSection: {
    flexShrink: 0,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: COLORS.accent,
  },

  sharedHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 6,
  },

  sharedHeaderAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    flexShrink: 0,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // HERO SECTION
  terraHero: {
    width: '100%',
    alignSelf: 'stretch',
    padding: 18,
    marginTop: 6,
    marginBottom: 18,
    borderRadius: 22,
    backgroundColor: COLORS.forestDeep,
    overflow: 'hidden',
    shadowColor: COLORS.forestShadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 6,
  },

  terraHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 6,
    marginBottom: 12,
  },

  terraHeroTitle: {
    color: COLORS.white,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '900',
    letterSpacing: -0.8,
    marginBottom: 10,
  },

  terraHeroDescription: {
    color: COLORS.greenTextLight,
    maxWidth: '100%',
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 14,
  },

  terraFieldVisual: {
    width: '100%',
    minHeight: 84,
    height: 'auto',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 11,
    marginTop: 4,
    marginBottom: 14,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },

  terraFieldCircleOuter: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: COLORS.greenTextLight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginRight: 11,
    backgroundColor: 'rgba(141,204,81,0.16)',
  },
  terraFieldCircleMiddle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: COLORS.greenTextBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  terraFieldCircleInner: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  terraFieldSymbol: {
    color: COLORS.amberBright,
    fontSize: 18,
    lineHeight: 20,
    fontWeight: '900',
    textAlign: 'center',
  },

  terraFieldCopy: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },

  terraFieldHeading: {
    color: COLORS.white,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '800',
    marginTop: 3,
  },

  terraFieldCaption: {
    color: COLORS.greenTextLight,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },

  terraHeroButton: {
    width: '100%',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: COLORS.accent,
  },

  terraHeroFootnote: {
    color: COLORS.greenTextLight,
    fontSize: 9,
    lineHeight: 14,
    marginTop: 10,
  },

  // SECTION HEADINGS
  terraSectionHeading: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 8,
    marginTop: 3,
    marginBottom: 12,
  },

  terraExploreHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 5,
    marginTop: 16,
    marginBottom: 12,
  },

  // MODULE GRID
  terraShortcutGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'stretch',
    marginBottom: 16,
  },

  terraShortcut: {
    width: '48.5%',
    minHeight: 142,
    padding: 13,
    marginBottom: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    shadowColor: COLORS.forestShadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },

  terraShortcutGridCompact: {
    justifyContent: 'flex-start',
  },

  terraShortcutCompact: {
    width: '100%',
    minHeight: 114,
  },

  terraShortcutTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },

  terraShortcutTitle: {
    color: COLORS.forestDeep,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '900',
  },

  terraShortcutDetail: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
    flexGrow: 1,
  },

  terraShortcutArrow: {
    color: COLORS.green,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginTop: 10,
  },

  terraNotice: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.accentLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 13,
    marginTop: 4,
    marginBottom: 8,
  },

  // BOTTOM NAVIGATION
  bottomNav: {
    width: '94%',
    maxWidth: 406,
    minHeight: 64,
    alignSelf: 'center',
    flexShrink: 0,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 5,
    paddingVertical: 6,
    borderRadius: 22,
    backgroundColor: COLORS.forestDeep,
    shadowColor: COLORS.forestShadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 10,
  },

  navItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 5,
    borderRadius: 16,
  },

  profileAuthActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },

  profileAuthPrimary: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },

  profileAuthPrimaryText: {
    color: COLORS.accentText,
    fontSize: 12,
    fontWeight: '900',
  },

  profileAuthSecondary: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },

  profileAuthSecondaryText: {
    color: COLORS.forestDeep,
    fontSize: 12,
    fontWeight: '800',
  },

  profileForgotLink: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 4,
  },

  profileForgotLinkText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '800',
  },

  showMoreListBtn: {
    marginTop: 12,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },

  showMoreListBtnText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '800',
  },
  backNavBar: {
    width: '94%',
    maxWidth: 406,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: GOLDEN_SPACING.xs,
    marginTop: 2,
    marginBottom: GOLDEN_SPACING.xxs,
    paddingHorizontal: GOLDEN_SPACING.xxs,
  },
  backNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: GOLDEN_SPACING.sm,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: 6,
  },
  backNavBtnText: {
    color: COLORS.forestDeep,
    fontSize: 11,
    fontWeight: '900',
  },
  backNavBreadcrumb: {
    flex: GOLDEN_LAYOUT.primary,
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  backNavHomeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accentLight,
    borderRadius: GOLDEN_SPACING.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  backNavHomeText: {
    color: COLORS.accentText,
    fontSize: 10,
    fontWeight: '900',
  },
  trendsTabShell: {
    backgroundColor: COLORS.surface,
    borderRadius: GOLDEN_RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: GOLDEN_SPACING.xxs + 2,
    marginBottom: GOLDEN_SPACING.sm,
  },
  trendsTabScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xs,
  },
  trendsTabPill: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xs,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs,
    borderRadius: GOLDEN_RADII.sm,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  trendsTabPillActive: {
    backgroundColor: COLORS.forestDeep,
    borderColor: COLORS.forestDeep,
  },
  trendsTabPillText: {
    color: COLORS.text,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  trendsTabPillTextActive: {
    color: COLORS.white,
  },
  trendsTabCount: {
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: COLORS.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trendsTabCountActive: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  trendsTabCountText: {
    color: COLORS.accentText,
    fontSize: 10,
    fontWeight: '900',
  },
  trendsTabCountTextActive: {
    color: COLORS.white,
  },
});

const styles = {
  ...baseStyles,
  ...premiumOverrides,
  ...finalOverrides,
  ...homeRedesignStyles,
  ...terraTechStyles,
  ...unifiedTerraStyles,
  ...finalResponsiveNavigationStyles,
  ...mandiRedesignStyles,
  ...watchlistCompactStyles,
  ...homeMobileFitStyles,
  ...sharedAppShellStyles,
  ...forecastEnhancementStyles,
  ...premiumLayoutCorrectionStyles,

  // Final responsive overrides
  ...responsiveAppStyles,
};
