import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { designTokens } from '../theme/tokens';
import {
  GOLDEN_LAYOUT,
  GOLDEN_LINE_HEIGHT,
  GOLDEN_RADII,
  GOLDEN_SPACING,
  GOLDEN_TYPE_SCALE,
} from '../theme/goldenRatio';
import { PriceTrendInfo, TrendBadge } from '../components/PriceTrendBadge';
import {
  LocationDropdownOption,
  LocationFilterDropdowns,
} from '../components/LocationFilterDropdowns';
import { CategoryFilterBar } from '../components/CategoryFilterBar';
import { CompactPaginationBar } from '../components/CompactPaginationBar';
import {
  CommodityCategoryFilter,
  classifyCommodityCategory,
  getCategoryMeta,
} from '../utils/commodityCategories';

const C = designTokens.colors;

export type MandiPriceRecord = {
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

type DatePreset = 'all' | '7d' | '30d' | '90d';
type InspectorSort = 'latest' | 'high' | 'low';

const MARKETS_PER_PAGE = 5;
const PANEL_PREVIEW_ROWS = 3;
const INSPECTOR_PAGE_SIZE = 6;

function formatPrice(value: number | null) {
  if (value === null || !Number.isFinite(value)) return '—';
  return (
    '₹' +
    new Intl.NumberFormat('en-IN', {
      maximumFractionDigits: 2,
    }).format(value)
  );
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

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function toCountedOptions(values: string[]): LocationDropdownOption[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const val = raw.trim();
    if (!val) continue;
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([value, count]) => ({ value, count }));
}

export function MandisScreen({
  records,
  trendMap,
  loading,
  error,
  onRefresh,
  watchlistKeys,
  watchlistReady,
  onToggleWatchlist,
  selectedCategory: controlledCategory,
  onSelectCategory: onControlledCategoryChange,
}: {
  records: MandiPriceRecord[];
  trendMap: Record<string, PriceTrendInfo>;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  watchlistKeys: string[];
  watchlistReady: boolean;
  onToggleWatchlist: (record: MandiPriceRecord) => void;
  selectedCategory?: CommodityCategoryFilter;
  onSelectCategory?: (category: CommodityCategoryFilter) => void;
}) {
  const [search, setSearch] = useState('');
  const [internalCategory, setInternalCategory] =
    useState<CommodityCategoryFilter>('all');
  const selectedCategory = controlledCategory ?? internalCategory;
  const setSelectedCategory = (next: CommodityCategoryFilter) => {
    if (onControlledCategoryChange) {
      onControlledCategoryChange(next);
    } else {
      setInternalCategory(next);
    }
    setMarketPage(1);
  };

  const [filtersCollapsed, setFiltersCollapsed] = useState(false);
  const [dateDrawerOpen, setDateDrawerOpen] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedState, setSelectedState] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [selectedTaluk, setSelectedTaluk] = useState('');
  const [selectedPincode, setSelectedPincode] = useState('');

  // Single-accordion by default to eliminate endless vertical sprawl
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);
  const [expandAllOnPage, setExpandAllOnPage] = useState(false);
  const [marketPage, setMarketPage] = useState(1);

  // Market Inspector Modal for markets with >3 entries (zero scroll fatigue)
  const [inspectedGroup, setInspectedGroup] = useState<{
    commodity: string;
    market: string;
    location: string;
    records: MandiPriceRecord[];
  } | null>(null);
  const [inspectorVariety, setInspectorVariety] = useState('');
  const [inspectorSort, setInspectorSort] = useState<InspectorSort>('latest');
  const [inspectorPage, setInspectorPage] = useState(1);

  // Cascading dropdown options derived strictly from verified records
  const stateOptions = useMemo(
    () => toCountedOptions(records.map((r) => r.state || '')),
    [records],
  );

  const districtOptions = useMemo(() => {
    const scoped = selectedState
      ? records.filter((r) => (r.state || '').trim() === selectedState)
      : records;
    return toCountedOptions(scoped.map((r) => r.district || ''));
  }, [records, selectedState]);

  const talukOptions = useMemo(() => {
    const scoped = records.filter((r) => {
      if (selectedState && (r.state || '').trim() !== selectedState) {
        return false;
      }
      if (selectedDistrict && (r.district || '').trim() !== selectedDistrict) {
        return false;
      }
      return true;
    });
    return toCountedOptions(scoped.map((r) => r.taluk || r.market || ''));
  }, [records, selectedState, selectedDistrict]);

  const effectiveFrom = useMemo(() => {
    if (dateFrom.trim()) return dateFrom.trim();
    if (datePreset === '7d') return isoDaysAgo(7);
    if (datePreset === '30d') return isoDaysAgo(30);
    if (datePreset === '90d') return isoDaysAgo(90);
    return '';
  }, [dateFrom, datePreset]);

  const effectiveTo = dateTo.trim();
  const hasDateFilter = Boolean(
    datePreset !== 'all' || dateFrom.trim() || dateTo.trim(),
  );

  const activeFilterCount =
    (selectedCategory !== 'all' ? 1 : 0) +
    (hasDateFilter ? 1 : 0) +
    (selectedState ? 1 : 0) +
    (selectedDistrict ? 1 : 0) +
    (selectedTaluk ? 1 : 0) +
    (selectedPincode.trim() ? 1 : 0);

  const clearLocationFilters = () => {
    setSelectedState('');
    setSelectedDistrict('');
    setSelectedTaluk('');
    setSelectedPincode('');
    setMarketPage(1);
  };

  const clearAllFilters = () => {
    setSearch('');
    setSelectedCategory('all');
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
    clearLocationFilters();
  };

  const handleStateChange = (nextState: string) => {
    setSelectedState(nextState);
    setSelectedDistrict('');
    setSelectedTaluk('');
    setMarketPage(1);
  };

  const handleDistrictChange = (nextDistrict: string) => {
    setSelectedDistrict(nextDistrict);
    setSelectedTaluk('');
    setMarketPage(1);
  };

  const handleTalukChange = (nextTaluk: string) => {
    setSelectedTaluk(nextTaluk);
    setMarketPage(1);
  };

  const handlePincodeChange = (nextPin: string) => {
    setSelectedPincode(nextPin);
    setMarketPage(1);
  };

  const query = search.trim().toLowerCase();
  const pincodeQuery = selectedPincode.trim();

  const baseFilteredWithoutCategory = useMemo(() => {
    return records.filter((record) => {
      if (selectedState && (record.state || '').trim() !== selectedState) {
        return false;
      }
      if (
        selectedDistrict &&
        (record.district || '').trim() !== selectedDistrict
      ) {
        return false;
      }
      if (selectedTaluk) {
        const talukOrMarket = (record.taluk || record.market || '').trim();
        if (talukOrMarket !== selectedTaluk) return false;
      }
      if (pincodeQuery) {
        const recPin = (record.pincode || '').trim();
        if (!recPin.includes(pincodeQuery)) return false;
      }
      if (effectiveFrom && record.priceDate && record.priceDate < effectiveFrom) {
        return false;
      }
      if (effectiveTo && record.priceDate && record.priceDate > effectiveTo) {
        return false;
      }
      if (!query) return true;
      const catLabel = getCategoryMeta(
        classifyCommodityCategory(record.commodity, record.category),
      ).label;
      return [
        record.market,
        record.taluk,
        record.district,
        record.state,
        record.pincode,
        record.commodity,
        record.variety,
        record.source,
        catLabel,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [
    records,
    selectedState,
    selectedDistrict,
    selectedTaluk,
    pincodeQuery,
    effectiveFrom,
    effectiveTo,
    query,
  ]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CommodityCategoryFilter, number> = {
      all: baseFilteredWithoutCategory.length,
      cash_crop: 0,
      food_crop: 0,
      animal_husbandry: 0,
    };
    for (const record of baseFilteredWithoutCategory) {
      const key = classifyCommodityCategory(record.commodity, record.category);
      counts[key] += 1;
    }
    return counts;
  }, [baseFilteredWithoutCategory]);

  const filtered = useMemo(() => {
    if (selectedCategory === 'all') return baseFilteredWithoutCategory;
    return baseFilteredWithoutCategory.filter(
      (record) =>
        classifyCommodityCategory(record.commodity, record.category) ===
        selectedCategory,
    );
  }, [baseFilteredWithoutCategory, selectedCategory]);

  const marketGroups = useMemo(() => {
    const groups: Record<string, MandiPriceRecord[]> = {};
    for (const record of filtered) {
      const key = [
        record.commodity || 'Other commodities',
        record.market || 'Market not reported',
        record.taluk || '',
        record.district || '',
        record.state || '',
      ].join('|||');
      if (!groups[key]) groups[key] = [];
      groups[key].push(record);
    }
    return Object.entries(groups)
      .map(
        ([key, list]) =>
          [
            key,
            [...list].sort((a, b) => b.priceDate.localeCompare(a.priceDate)),
          ] as [string, MandiPriceRecord[]],
      )
      .sort((a, b) => {
        const first = a[1][0];
        const second = b[1][0];
        return `${first.commodity}-${first.market}`.localeCompare(
          `${second.commodity}-${second.market}`,
        );
      });
  }, [filtered]);

  const totalMarketPages = Math.max(
    1,
    Math.ceil(marketGroups.length / MARKETS_PER_PAGE),
  );
  const safeMarketPage = Math.min(marketPage, totalMarketPages);
  const pageStart = (safeMarketPage - 1) * MARKETS_PER_PAGE;
  const visibleGroups = marketGroups.slice(
    pageStart,
    pageStart + MARKETS_PER_PAGE,
  );

  const isGroupExpanded = (groupKey: string, idx: number) => {
    if (expandAllOnPage) return true;
    if (expandedGroupKey !== null) return expandedGroupKey === groupKey;
    return idx === 0;
  };

  const toggleGroup = (groupKey: string, idx: number) => {
    if (expandAllOnPage) {
      setExpandAllOnPage(false);
      setExpandedGroupKey(groupKey);
      return;
    }
    const currentlyOpen = isGroupExpanded(groupKey, idx);
    setExpandedGroupKey(currentlyOpen ? '__none__' : groupKey);
  };

  const openInspector = (
    commodity: string,
    market: string,
    location: string,
    marketRecords: MandiPriceRecord[],
  ) => {
    setInspectorVariety('');
    setInspectorSort('latest');
    setInspectorPage(1);
    setInspectedGroup({ commodity, market, location, records: marketRecords });
  };

  const inspectorVarieties = useMemo(() => {
    if (!inspectedGroup) return [];
    return Array.from(
      new Set(
        inspectedGroup.records
          .map((r) => (r.variety || 'Standard variety').trim())
          .filter(Boolean),
      ),
    ).sort();
  }, [inspectedGroup]);

  const inspectorFilteredRecords = useMemo(() => {
    if (!inspectedGroup) return [];
    const scoped = inspectorVariety
      ? inspectedGroup.records.filter(
          (r) => (r.variety || 'Standard variety').trim() === inspectorVariety,
        )
      : inspectedGroup.records;
    const sorted = [...scoped];
    if (inspectorSort === 'high') {
      sorted.sort((a, b) => (b.modalPrice ?? -1) - (a.modalPrice ?? -1));
    } else if (inspectorSort === 'low') {
      sorted.sort(
        (a, b) =>
          (a.modalPrice ?? Number.MAX_SAFE_INTEGER) -
          (b.modalPrice ?? Number.MAX_SAFE_INTEGER),
      );
    } else {
      sorted.sort((a, b) => b.priceDate.localeCompare(a.priceDate));
    }
    return sorted;
  }, [inspectedGroup, inspectorVariety, inspectorSort]);

  const inspectorTotalPages = Math.max(
    1,
    Math.ceil(inspectorFilteredRecords.length / INSPECTOR_PAGE_SIZE),
  );
  const safeInspectorPage = Math.min(inspectorPage, inspectorTotalPages);
  const inspectorSlice = inspectorFilteredRecords.slice(
    (safeInspectorPage - 1) * INSPECTOR_PAGE_SIZE,
    safeInspectorPage * INSPECTOR_PAGE_SIZE,
  );

  const renderVarietyRow = (
    record: MandiPriceRecord,
    index: number,
    isLast: boolean,
  ) => {
    const saved = watchlistKeys.includes(record.id);
    const rowTrend = trendMap[record.id];

    return (
      <View
        key={`${record.id}-${index}`}
        style={[styles.varietyRow, isLast && styles.lastVarietyRow]}
      >
        <View style={styles.varietyTopSplit}>
          {/* Primary 61.8% */}
          <View style={styles.varietyMain}>
            <View style={styles.varietyNameLine}>
              <Text style={styles.varietyName}>
                {record.variety || 'Standard variety'}
              </Text>
              {record.verificationStatus ? (
                <View style={styles.verifiedPill}>
                  <Text style={styles.verifiedPillText}>✓ VERIFIED</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.varietySource} numberOfLines={1}>
              {record.source || 'Source not reported'}
            </Text>
            <Text style={styles.varietyDate}>
              {formatPriceDate(record.priceDate)}
            </Text>
          </View>

          {/* Secondary 38.2% */}
          <View style={styles.varietyPriceBlock}>
            <Text style={styles.varietyPrice}>
              {formatPrice(record.modalPrice)}
            </Text>
            <TrendBadge trend={rowTrend} compact />
            <Text style={styles.varietyRange}>
              {formatPrice(record.minimumPrice)} –{' '}
              {formatPrice(record.maximumPrice)}
            </Text>
          </View>
        </View>

        <View style={styles.varietyFooter}>
          <Text style={styles.unitText} numberOfLines={1}>
            Unit: {record.priceUnit || 'Not reported'}
          </Text>
          <Pressable
            disabled={!watchlistReady}
            onPress={() => onToggleWatchlist(record)}
            accessibilityRole="button"
            style={[
              styles.saveAction,
              saved && styles.saveActionSaved,
              !watchlistReady && styles.saveActionDisabled,
            ]}
          >
            <Text
              style={[
                styles.saveActionText,
                saved && styles.saveActionTextSaved,
              ]}
            >
              {saved ? '✓ Saved' : '＋ Watchlist'}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.wrapper}>
      {/* Compact Golden-Ratio Hero Card */}
      <View style={styles.hero}>
        <View style={styles.heroHeaderRow}>
          <View style={styles.heroCopyCol}>
            <Text style={styles.eyebrow}>MARKET INTELLIGENCE</Text>
            <Text style={styles.title}>Market prices</Text>
          </View>
          <Pressable
            onPress={onRefresh}
            accessibilityRole="button"
            accessibilityLabel="Refresh market observations"
            style={styles.refreshBtn}
          >
            <Feather name="refresh-cw" size={13} color={C.accentText} />
            <Text style={styles.refreshBtnText}>Refresh</Text>
          </Pressable>
        </View>

        <View style={styles.heroBottom}>
          <View style={styles.heroMetricItem}>
            <Text style={styles.heroNumber}>{filtered.length}</Text>
            <Text style={styles.heroCaption}>OBSERVATIONS</Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroMetricItem}>
            <Text style={styles.heroNumber}>{marketGroups.length}</Text>
            <Text style={styles.heroCaption}>MARKETS</Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroMetricItem}>
            <Text style={styles.heroNumber}>
              {safeMarketPage}/{totalMarketPages}
            </Text>
            <Text style={styles.heroCaption}>PAGE</Text>
          </View>
        </View>
      </View>

      {/* Golden-Ratio Search, Category & Cascading Location Filter Card */}
      <View style={styles.searchCard}>
        {/* Primary Search (61.8%) + Collapse/Date Triggers (38.2%) */}
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Feather name="search" size={16} color={C.green} />
            <TextInput
              value={search}
              onChangeText={(val) => {
                setSearch(val);
                setMarketPage(1);
              }}
              placeholder="Search crop, variety, mandi..."
              placeholderTextColor={C.placeholderMuted}
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="Search crop, variety, or mandi"
            />
            {search.length > 0 ? (
              <Pressable
                onPress={() => {
                  setSearch('');
                  setMarketPage(1);
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                hitSlop={8}
              >
                <Feather name="x" size={15} color={C.muted} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => setFiltersCollapsed((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel="Toggle filter controls"
            style={[
              styles.dateToggleBtn,
              activeFilterCount > 0 && styles.dateToggleBtnActive,
            ]}
          >
            <Feather
              name={filtersCollapsed ? 'chevron-down' : 'chevron-up'}
              size={14}
              color={activeFilterCount > 0 ? C.accentText : C.green}
            />
            <Text
              style={[
                styles.dateToggleText,
                activeFilterCount > 0 && styles.dateToggleTextActive,
              ]}
              numberOfLines={1}
            >
              {activeFilterCount > 0
                ? `Filters (${activeFilterCount})`
                : 'Filters'}
            </Text>
          </Pressable>
        </View>

        {!filtersCollapsed ? (
          <>
            <View style={styles.searchDivider} />

            {/* Category Selector: All, Cash Crop, Food Crop, Animal Husbandry */}
            <CategoryFilterBar
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              counts={categoryCounts}
            />

            <View style={styles.searchDivider} />

            {/* Cascading State, District, Taluk Dropdowns + Optional Pincode */}
            <LocationFilterDropdowns
              states={stateOptions}
              districts={districtOptions}
              taluks={talukOptions}
              selectedState={selectedState}
              selectedDistrict={selectedDistrict}
              selectedTaluk={selectedTaluk}
              pincode={selectedPincode}
              onSelectState={handleStateChange}
              onSelectDistrict={handleDistrictChange}
              onSelectTaluk={handleTalukChange}
              onChangePincode={handlePincodeChange}
              onClearAll={clearLocationFilters}
            />

            {/* Compact Date Range Toggle */}
            <Pressable
              onPress={() => setDateDrawerOpen((v) => !v)}
              accessibilityRole="button"
              style={styles.dateExpandRow}
            >
              <View style={styles.dateExpandLeft}>
                <Feather name="calendar" size={13} color={C.green} />
                <Text style={styles.dateExpandLabel}>
                  {hasDateFilter ? 'Date Range (Active)' : 'Date Range (Optional)'}
                </Text>
              </View>
              <Feather
                name={dateDrawerOpen ? 'chevron-up' : 'chevron-down'}
                size={15}
                color={C.mutedStrong}
              />
            </Pressable>

            {dateDrawerOpen ? (
              <View style={styles.dateDrawer}>
                <View style={styles.chipRow}>
                  {(
                    [
                      { key: 'all', label: 'All dates' },
                      { key: '7d', label: 'Last 7d' },
                      { key: '30d', label: 'Last 30d' },
                      { key: '90d', label: 'Last 90d' },
                    ] as { key: DatePreset; label: string }[]
                  ).map((preset) => {
                    const active =
                      datePreset === preset.key &&
                      !dateFrom.trim() &&
                      !dateTo.trim();
                    return (
                      <Pressable
                        key={preset.key}
                        onPress={() => {
                          setDatePreset(preset.key);
                          setDateFrom('');
                          setDateTo('');
                          setMarketPage(1);
                        }}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active && styles.chipTextActive,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.dateInputRow}>
                  <View style={styles.dateInputCol}>
                    <Text style={styles.dateInputLabel}>FROM (YYYY-MM-DD)</Text>
                    <TextInput
                      value={dateFrom}
                      onChangeText={(val) => {
                        setDateFrom(val);
                        setDatePreset('all');
                        setMarketPage(1);
                      }}
                      placeholder="2026-01-01"
                      placeholderTextColor={C.placeholderMuted}
                      style={styles.dateInput}
                    />
                  </View>
                  <View style={styles.dateInputCol}>
                    <Text style={styles.dateInputLabel}>TO (YYYY-MM-DD)</Text>
                    <TextInput
                      value={dateTo}
                      onChangeText={(val) => {
                        setDateTo(val);
                        setDatePreset('all');
                        setMarketPage(1);
                      }}
                      placeholder="2026-12-31"
                      placeholderTextColor={C.placeholderMuted}
                      style={styles.dateInput}
                    />
                  </View>
                </View>
              </View>
            ) : null}
          </>
        ) : null}
      </View>

      {/* Results Header */}
      <View style={styles.resultsHeader}>
        <View style={styles.resultsHeadingBlock}>
          <Text style={styles.sectionLabel}>MARKET DISCOVERY</Text>
          <Text style={styles.resultsTitle}>
            {marketGroups.length}{' '}
            {marketGroups.length === 1 ? 'market' : 'markets'}
          </Text>
        </View>
        {visibleGroups.length > 1 ? (
          <Pressable
            onPress={() => setExpandAllOnPage((v) => !v)}
            accessibilityRole="button"
            style={styles.expandAllBtn}
          >
            <Text style={styles.expandAllText}>
              {expandAllOnPage ? 'Focus 1 panel' : 'Expand page'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {loading && records.length === 0 ? (
        <View style={styles.emptyCard}>
          <ActivityIndicator color={C.green} />
          <Text style={styles.emptyText}>Loading market observations...</Text>
        </View>
      ) : error && records.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Market data unavailable</Text>
          <Text style={styles.emptyText}>{error}</Text>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>
            {selectedCategory !== 'all'
              ? `No verified ${getCategoryMeta(selectedCategory).label.toLowerCase()} observations`
              : 'No matching observations'}
          </Text>
          <Text style={styles.emptyText}>
            Try switching category or adjusting your state, district, taluk,
            optional pincode, date range, or search keyword.
          </Text>
          {search || activeFilterCount > 0 ? (
            <Pressable onPress={clearAllFilters} style={styles.resetBtn}>
              <Text style={styles.resetBtnText}>Reset all filters</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <>
          {visibleGroups.map(([groupKey, marketRecords], idx) => {
            const first = marketRecords[0];
            const commodity = first.commodity || 'Other commodities';
            const market = first.market || 'Market not reported';
            const locationParts = [
              first.taluk,
              first.district,
              first.state,
            ].filter(Boolean);
            const location = first.pincode
              ? `${locationParts.join(', ')}${locationParts.length ? ' · ' : ''}PIN ${first.pincode}`
              : locationParts.join(', ');
            const expanded = isGroupExpanded(groupKey, idx);
            const headlineTrend = trendMap[first.id];
            const categoryMeta = getCategoryMeta(
              classifyCommodityCategory(first.commodity, first.category),
            );
            const previewRows = marketRecords.slice(0, PANEL_PREVIEW_ROWS);
            const hiddenCount = Math.max(
              0,
              marketRecords.length - previewRows.length,
            );

            return (
              <View key={groupKey} style={styles.panel}>
                <Pressable
                  onPress={() => toggleGroup(groupKey, idx)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  style={styles.panelHeader}
                >
                  {/* Primary 61.8% column */}
                  <View style={styles.panelPrimaryCol}>
                    <View style={styles.panelIcon}>
                      <Feather name="map-pin" size={16} color={C.accentText} />
                    </View>
                    <View style={styles.panelHeading}>
                      <View style={styles.panelCommodityLine}>
                        <Text style={styles.panelCommodity}>{commodity}</Text>
                        <View style={styles.categoryChip}>
                          <Text style={styles.categoryChipText}>
                            {categoryMeta.shortLabel.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.panelMarket} numberOfLines={1}>
                        {market}
                      </Text>
                      {location ? (
                        <Text style={styles.panelLocation} numberOfLines={1}>
                          {location}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  {/* Secondary 38.2% column */}
                  <View style={styles.panelRightSummary}>
                    <Text style={styles.panelPricePreview}>
                      {formatPrice(first.modalPrice)}
                    </Text>
                    <TrendBadge trend={headlineTrend} compact />
                    <View style={styles.panelCountRow}>
                      <Text style={styles.panelCountText}>
                        {marketRecords.length}{' '}
                        {marketRecords.length === 1 ? 'entry' : 'entries'}
                      </Text>
                      <Feather
                        name={expanded ? 'chevron-up' : 'chevron-down'}
                        size={14}
                        color={C.green}
                      />
                    </View>
                  </View>
                </Pressable>

                {expanded ? (
                  <>
                    <View style={styles.tableHeader}>
                      <Text style={styles.tableHeading}>
                        LATEST {previewRows.length} OF {marketRecords.length}
                      </Text>
                      <Text style={styles.tableHeading}>MODAL PRICE</Text>
                    </View>

                    {previewRows.map((record, index) =>
                      renderVarietyRow(
                        record,
                        index,
                        index === previewRows.length - 1 && hiddenCount === 0,
                      ),
                    )}

                    {hiddenCount > 0 ? (
                      <Pressable
                        onPress={() =>
                          openInspector(
                            commodity,
                            market,
                            location,
                            marketRecords,
                          )
                        }
                        accessibilityRole="button"
                        style={styles.inspectAllBtn}
                      >
                        <Text style={styles.inspectAllBtnText}>
                          Inspect all {marketRecords.length} entries &amp; filter
                          varieties
                        </Text>
                        <Feather
                          name="arrow-up-right"
                          size={15}
                          color={C.accentText}
                        />
                      </Pressable>
                    ) : null}
                  </>
                ) : null}
              </View>
            );
          })}

          {/* Bounded Page-Based Pagination (Zero Endless Scroll) */}
          <CompactPaginationBar
            page={safeMarketPage}
            pageSize={MARKETS_PER_PAGE}
            totalItems={marketGroups.length}
            onPageChange={(nextPage) => {
              setMarketPage(nextPage);
              setExpandedGroupKey(null);
            }}
            itemLabel="markets"
          />
        </>
      )}

      {error && records.length > 0 ? (
        <Text style={styles.inlineError}>{error}</Text>
      ) : null}

      {/* Full Market Inspector Modal (Instant Variety Filter + Sort + Pagination) */}
      <Modal
        visible={inspectedGroup !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setInspectedGroup(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setInspectedGroup(null)}
            accessibilityLabel="Close market inspector"
          />
          {inspectedGroup ? (
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <View style={styles.modalTitleWrap}>
                  <Text style={styles.modalEyebrow}>
                    {inspectedGroup.commodity.toUpperCase()}
                  </Text>
                  <Text style={styles.modalTitle} numberOfLines={1}>
                    {inspectedGroup.market}
                  </Text>
                  {inspectedGroup.location ? (
                    <Text style={styles.modalSubtitle} numberOfLines={1}>
                      {inspectedGroup.location}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => setInspectedGroup(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Close modal"
                  style={styles.modalCloseBtn}
                >
                  <Feather name="x" size={18} color={C.forestDeep} />
                </Pressable>
              </View>

              {/* Sort pills */}
              <View style={styles.modalControlsRow}>
                {(
                  [
                    { key: 'latest', label: 'Latest' },
                    { key: 'high', label: 'Highest ₹' },
                    { key: 'low', label: 'Lowest ₹' },
                  ] as { key: InspectorSort; label: string }[]
                ).map((opt) => {
                  const active = inspectorSort === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => {
                        setInspectorSort(opt.key);
                        setInspectorPage(1);
                      }}
                      style={[
                        styles.sortChip,
                        active && styles.sortChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.sortChipText,
                          active && styles.sortChipTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Variety filter chips */}
              {inspectorVarieties.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.varietyFilterRow}
                  style={styles.varietyFilterScroll}
                >
                  <Pressable
                    onPress={() => {
                      setInspectorVariety('');
                      setInspectorPage(1);
                    }}
                    style={[
                      styles.chip,
                      !inspectorVariety && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        !inspectorVariety && styles.chipTextActive,
                      ]}
                    >
                      All varieties ({inspectedGroup.records.length})
                    </Text>
                  </Pressable>
                  {inspectorVarieties.map((v) => {
                    const active = inspectorVariety === v;
                    return (
                      <Pressable
                        key={v}
                        onPress={() => {
                          setInspectorVariety(active ? '' : v);
                          setInspectorPage(1);
                        }}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active && styles.chipTextActive,
                          ]}
                        >
                          {v}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <ScrollView style={styles.modalBody}>
                {inspectorSlice.map((rec, i) =>
                  renderVarietyRow(rec, i, i === inspectorSlice.length - 1),
                )}
              </ScrollView>

              <CompactPaginationBar
                page={safeInspectorPage}
                pageSize={INSPECTOR_PAGE_SIZE}
                totalItems={inspectorFilteredRecords.length}
                onPageChange={setInspectorPage}
                itemLabel="entries"
              />
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  hero: {
    backgroundColor: C.forestDeep,
    borderRadius: GOLDEN_RADII.md,
    padding: GOLDEN_SPACING.sm + 5,
    marginBottom: GOLDEN_SPACING.sm,
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: GOLDEN_SPACING.xs },
    shadowOpacity: 0.14,
    shadowRadius: GOLDEN_SPACING.sm,
    elevation: 5,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: GOLDEN_SPACING.sm,
  },
  heroCopyCol: {
    flex: GOLDEN_LAYOUT.primaryFlex,
    minWidth: 0,
  },
  eyebrow: {
    color: C.accent,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  title: {
    color: C.white,
    fontSize: GOLDEN_TYPE_SCALE.heading - 2,
    lineHeight: GOLDEN_LINE_HEIGHT.heading - 4,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginTop: 2,
  },
  heroBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: GOLDEN_SPACING.sm,
    paddingTop: GOLDEN_SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
  },
  heroMetricItem: {
    flex: 1,
  },
  heroNumber: {
    color: C.white,
    fontSize: GOLDEN_TYPE_SCALE.section - 1,
    fontWeight: '900',
  },
  heroCaption: {
    color: C.greenTextLight,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 1,
  },
  heroDivider: {
    width: 1,
    height: GOLDEN_SPACING.md + 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginHorizontal: GOLDEN_SPACING.sm,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xxs + 2,
    backgroundColor: C.accent,
    borderRadius: GOLDEN_RADII.sm,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs,
    minHeight: 38,
  },
  refreshBtnText: {
    color: C.accentText,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '900',
  },
  searchCard: {
    backgroundColor: C.surface,
    borderRadius: GOLDEN_RADII.md,
    borderWidth: 1,
    borderColor: C.border,
    padding: GOLDEN_SPACING.sm,
    marginBottom: GOLDEN_SPACING.sm + 4,
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: GOLDEN_SPACING.xxs },
    shadowOpacity: 0.06,
    shadowRadius: GOLDEN_SPACING.sm,
    elevation: 2,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xs,
  },
  searchBox: {
    flex: GOLDEN_LAYOUT.primaryFlex, // 61.8%
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xs,
    backgroundColor: C.background,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_RADII.sm,
    paddingHorizontal: GOLDEN_SPACING.sm,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.body,
    paddingVertical: GOLDEN_SPACING.xs,
  },
  dateToggleBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: GOLDEN_SPACING.xxs + 2,
    paddingHorizontal: GOLDEN_SPACING.sm,
    borderRadius: GOLDEN_RADII.sm,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
  },
  dateToggleBtnActive: {
    backgroundColor: C.accent,
    borderColor: C.accentStrong,
  },
  dateToggleText: {
    color: C.green,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  dateToggleTextActive: {
    color: C.accentText,
    fontWeight: '900',
  },
  searchDivider: {
    height: 1,
    backgroundColor: C.border,
    marginVertical: GOLDEN_SPACING.xs + 3,
  },
  dateExpandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: GOLDEN_SPACING.sm,
    paddingTop: GOLDEN_SPACING.xs + 2,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  dateExpandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xs,
  },
  dateExpandLabel: {
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  dateDrawer: {
    marginTop: GOLDEN_SPACING.xs + 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GOLDEN_SPACING.xs,
  },
  chip: {
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs,
    borderRadius: GOLDEN_RADII.xs,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
  },
  chipActive: {
    backgroundColor: C.accent,
    borderColor: C.accentStrong,
  },
  chipText: {
    color: C.mutedStrong,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '700',
  },
  chipTextActive: {
    color: C.accentText,
    fontWeight: '900',
  },
  dateInputRow: {
    flexDirection: 'row',
    gap: GOLDEN_SPACING.xs,
    marginTop: GOLDEN_SPACING.xs + 2,
  },
  dateInputCol: {
    flex: 1,
  },
  dateInputLabel: {
    color: C.mutedStrong,
    fontSize: 10,
    fontWeight: '800',
    marginBottom: GOLDEN_SPACING.xxs,
  },
  dateInput: {
    minHeight: 40,
    borderRadius: GOLDEN_RADII.xs,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
    paddingHorizontal: GOLDEN_SPACING.sm,
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.caption,
  },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: GOLDEN_SPACING.xs + 2,
  },
  resultsHeadingBlock: {
    flex: GOLDEN_LAYOUT.primaryFlex,
  },
  sectionLabel: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '900',
    letterSpacing: 1,
  },
  resultsTitle: {
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.section - 1,
    lineHeight: GOLDEN_LINE_HEIGHT.section - 2,
    fontWeight: '900',
    marginTop: 2,
  },
  expandAllBtn: {
    backgroundColor: C.accentLight,
    borderRadius: GOLDEN_RADII.xs,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs,
  },
  expandAllText: {
    color: C.accentText,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  panel: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_RADII.md,
    marginBottom: GOLDEN_SPACING.xs + 3,
    overflow: 'hidden',
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: GOLDEN_SPACING.xxs },
    shadowOpacity: 0.05,
    shadowRadius: GOLDEN_SPACING.xs,
    elevation: 2,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: GOLDEN_SPACING.sm,
    gap: GOLDEN_SPACING.sm,
  },
  panelPrimaryCol: {
    flex: GOLDEN_LAYOUT.primaryFlex, // 61.8%
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.sm - 2,
    minWidth: 0,
  },
  panelIcon: {
    width: 38,
    height: 38,
    borderRadius: GOLDEN_RADII.sm,
    backgroundColor: C.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  panelHeading: {
    flex: 1,
    minWidth: 0,
  },
  panelCommodityLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: GOLDEN_SPACING.xs - 2,
  },
  panelCommodity: {
    color: C.accentText,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '900',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  categoryChip: {
    backgroundColor: C.greenLight,
    borderRadius: GOLDEN_RADII.pill,
    paddingHorizontal: GOLDEN_SPACING.xs - 1,
    paddingVertical: 1,
  },
  categoryChipText: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  panelMarket: {
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.bodyLarge,
    lineHeight: GOLDEN_LINE_HEIGHT.bodyLarge - 4,
    fontWeight: '900',
    marginTop: 2,
  },
  panelLocation: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    lineHeight: GOLDEN_LINE_HEIGHT.caption - 1,
    marginTop: 1,
  },
  panelRightSummary: {
    flex: GOLDEN_LAYOUT.secondaryFlex, // 38.2%
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  panelPricePreview: {
    color: C.green,
    fontSize: GOLDEN_TYPE_SCALE.bodyLarge,
    fontWeight: '900',
  },
  panelCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xxs,
    marginTop: 3,
  },
  panelCountText: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '700',
  },
  tableHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: C.background,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  tableHeading: {
    color: C.mutedStrong,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  varietyRow: {
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs + 3,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  lastVarietyRow: {
    borderBottomWidth: 0,
  },
  varietyTopSplit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: GOLDEN_SPACING.sm,
  },
  varietyMain: {
    flex: GOLDEN_LAYOUT.primaryFlex, // 61.8%
    minWidth: 0,
  },
  varietyNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: GOLDEN_SPACING.xs - 2,
  },
  varietyName: {
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.body,
    lineHeight: GOLDEN_LINE_HEIGHT.body - 3,
    fontWeight: '900',
  },
  verifiedPill: {
    backgroundColor: C.accentLight,
    borderRadius: GOLDEN_RADII.xs,
    paddingHorizontal: GOLDEN_SPACING.xs - 2,
    paddingVertical: 1,
  },
  verifiedPillText: {
    color: C.accentText,
    fontSize: 9,
    fontWeight: '900',
  },
  varietySource: {
    color: C.green,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
    marginTop: 2,
  },
  varietyDate: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    marginTop: 1,
  },
  varietyPriceBlock: {
    flex: GOLDEN_LAYOUT.secondaryFlex, // 38.2%
    alignItems: 'flex-end',
  },
  varietyPrice: {
    color: C.green,
    fontSize: GOLDEN_TYPE_SCALE.section - 2,
    fontWeight: '900',
  },
  varietyRange: {
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '700',
    marginTop: 3,
    textAlign: 'right',
  },
  varietyFooter: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: GOLDEN_SPACING.xs,
  },
  unitText: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    flex: 1,
    paddingRight: GOLDEN_SPACING.xs,
  },
  saveAction: {
    backgroundColor: C.accentLight,
    borderRadius: GOLDEN_RADII.xs,
    paddingHorizontal: GOLDEN_SPACING.sm - 2,
    paddingVertical: 5,
    minHeight: 30,
    justifyContent: 'center',
  },
  saveActionSaved: {
    backgroundColor: C.forestDeep,
  },
  saveActionDisabled: {
    opacity: 0.45,
  },
  saveActionText: {
    color: C.accentText,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '900',
  },
  saveActionTextSaved: {
    color: C.white,
  },
  inspectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: C.accentLight,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.sm - 2,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  inspectAllBtnText: {
    color: C.accentText,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '900',
  },
  emptyCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_RADII.md,
    padding: GOLDEN_SPACING.lg,
    alignItems: 'center',
    marginBottom: GOLDEN_SPACING.md,
  },
  emptyTitle: {
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.bodyLarge,
    fontWeight: '900',
    textAlign: 'center',
  },
  emptyText: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.body,
    lineHeight: GOLDEN_LINE_HEIGHT.body,
    textAlign: 'center',
    marginTop: GOLDEN_SPACING.xs,
  },
  resetBtn: {
    backgroundColor: C.accent,
    borderRadius: GOLDEN_RADII.sm,
    paddingHorizontal: GOLDEN_SPACING.md,
    paddingVertical: GOLDEN_SPACING.sm,
    marginTop: GOLDEN_SPACING.md,
  },
  resetBtnText: {
    color: C.accentText,
    fontSize: GOLDEN_TYPE_SCALE.body,
    fontWeight: '900',
  },
  inlineError: {
    color: C.red,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    padding: GOLDEN_SPACING.xs,
  },
  // Market Inspector Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 39, 24, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: GOLDEN_SPACING.sm + 3,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '84%',
    backgroundColor: C.surface,
    borderRadius: GOLDEN_RADII.md,
    borderWidth: 1,
    borderColor: C.border,
    padding: GOLDEN_SPACING.sm + 5,
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: GOLDEN_SPACING.xs },
    shadowOpacity: 0.2,
    shadowRadius: GOLDEN_SPACING.md,
    elevation: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: GOLDEN_SPACING.sm,
  },
  modalTitleWrap: {
    flex: 1,
    minWidth: 0,
    paddingRight: GOLDEN_SPACING.sm,
  },
  modalEyebrow: {
    color: C.green,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '900',
    letterSpacing: 1,
  },
  modalTitle: {
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.section,
    lineHeight: GOLDEN_LINE_HEIGHT.section,
    fontWeight: '900',
    marginTop: 2,
  },
  modalSubtitle: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: GOLDEN_RADII.sm,
    backgroundColor: C.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalControlsRow: {
    flexDirection: 'row',
    gap: GOLDEN_SPACING.xs,
    marginBottom: GOLDEN_SPACING.xs,
  },
  sortChip: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: GOLDEN_RADII.xs,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
  },
  sortChipActive: {
    backgroundColor: C.forestDeep,
    borderColor: C.forestDeep,
  },
  sortChipText: {
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  sortChipTextActive: {
    color: C.white,
  },
  varietyFilterScroll: {
    maxHeight: 42,
    marginBottom: GOLDEN_SPACING.xs,
  },
  varietyFilterRow: {
    flexDirection: 'row',
    gap: GOLDEN_SPACING.xs,
    alignItems: 'center',
  },
  modalBody: {
    maxHeight: 360,
    borderTopWidth: 1,
    borderTopColor: C.border,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
});
