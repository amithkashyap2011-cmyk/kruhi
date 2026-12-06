import React, { useMemo, useState } from 'react';
import {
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

const C = designTokens.colors;

export type LocationDropdownOption = {
  value: string;
  count?: number;
};

type DropdownFieldKey = 'state' | 'district' | 'taluk';

export type LocationFilterDropdownsProps = {
  states: LocationDropdownOption[];
  districts: LocationDropdownOption[];
  taluks: LocationDropdownOption[];
  selectedState: string;
  selectedDistrict: string;
  selectedTaluk: string;
  pincode: string;
  onSelectState: (value: string) => void;
  onSelectDistrict: (value: string) => void;
  onSelectTaluk: (value: string) => void;
  onChangePincode: (value: string) => void;
  onClearAll?: () => void;
  talukLabel?: string;
  compact?: boolean;
};

export function LocationFilterDropdowns({
  states,
  districts,
  taluks,
  selectedState,
  selectedDistrict,
  selectedTaluk,
  pincode,
  onSelectState,
  onSelectDistrict,
  onSelectTaluk,
  onChangePincode,
  onClearAll,
  talukLabel = 'Taluk / Mandi',
  compact = false,
}: LocationFilterDropdownsProps) {
  const [openField, setOpenField] = useState<DropdownFieldKey | null>(null);
  const [modalQuery, setModalQuery] = useState('');

  const activeConfig = useMemo(() => {
    if (openField === 'state') {
      return {
        title: 'Select State',
        allLabel: 'All States',
        options: states,
        selected: selectedState,
        onSelect: (val: string) => {
          onSelectState(val);
        },
      };
    }
    if (openField === 'district') {
      return {
        title: selectedState
          ? `Districts in ${selectedState}`
          : 'Select District',
        allLabel: 'All Districts',
        options: districts,
        selected: selectedDistrict,
        onSelect: (val: string) => {
          onSelectDistrict(val);
        },
      };
    }
    if (openField === 'taluk') {
      return {
        title: selectedDistrict
          ? `Taluks in ${selectedDistrict}`
          : `Select ${talukLabel}`,
        allLabel: 'All Taluks',
        options: taluks,
        selected: selectedTaluk,
        onSelect: (val: string) => {
          onSelectTaluk(val);
        },
      };
    }
    return null;
  }, [
    openField,
    states,
    districts,
    taluks,
    selectedState,
    selectedDistrict,
    selectedTaluk,
    onSelectState,
    onSelectDistrict,
    onSelectTaluk,
    talukLabel,
  ]);

  const filteredModalOptions = useMemo(() => {
    if (!activeConfig) return [];
    const q = modalQuery.trim().toLowerCase();
    if (!q) return activeConfig.options;
    return activeConfig.options.filter((opt) =>
      opt.value.toLowerCase().includes(q),
    );
  }, [activeConfig, modalQuery]);

  const openPicker = (field: DropdownFieldKey) => {
    setModalQuery('');
    setOpenField(field);
  };

  const closePicker = () => {
    setOpenField(null);
    setModalQuery('');
  };

  const handlePincodeInput = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '').slice(0, 6);
    onChangePincode(digitsOnly);
  };

  const activeTags: { key: string; label: string; onRemove: () => void }[] = [];
  if (selectedState) {
    activeTags.push({
      key: 'state',
      label: `State: ${selectedState}`,
      onRemove: () => onSelectState(''),
    });
  }
  if (selectedDistrict) {
    activeTags.push({
      key: 'district',
      label: `District: ${selectedDistrict}`,
      onRemove: () => onSelectDistrict(''),
    });
  }
  if (selectedTaluk) {
    activeTags.push({
      key: 'taluk',
      label: `Taluk: ${selectedTaluk}`,
      onRemove: () => onSelectTaluk(''),
    });
  }
  if (pincode.trim()) {
    activeTags.push({
      key: 'pincode',
      label: `PIN: ${pincode.trim()}`,
      onRemove: () => onChangePincode(''),
    });
  }

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleGroup}>
          <Feather name="map-pin" size={14} color={C.green} />
          <Text style={styles.headerLabel}>LOCATION FILTERS</Text>
        </View>
        {activeTags.length > 0 && onClearAll ? (
          <Pressable
            onPress={onClearAll}
            accessibilityRole="button"
            accessibilityLabel="Reset location filters"
            hitSlop={8}
          >
            <Text style={styles.clearAllText}>Reset</Text>
          </Pressable>
        ) : (
          <Text style={styles.optionalHint}>Pincode optional</Text>
        )}
      </View>

      {/* Row 1: State + District dropdowns */}
      <View style={styles.gridRow}>
        <View style={styles.fieldCol}>
          <Text style={styles.fieldLabel}>STATE</Text>
          <Pressable
            onPress={() => openPicker('state')}
            accessibilityRole="button"
            accessibilityLabel={`Filter by State, current selection ${selectedState || 'All States'}`}
            style={[
              styles.dropdownTrigger,
              selectedState ? styles.dropdownTriggerActive : null,
            ]}
          >
            <Text
              style={[
                styles.dropdownValue,
                !selectedState && styles.dropdownPlaceholder,
              ]}
              numberOfLines={1}
            >
              {selectedState || 'All States'}
            </Text>
            <Feather
              name="chevron-down"
              size={16}
              color={selectedState ? C.forestDeep : C.muted}
            />
          </Pressable>
        </View>

        <View style={styles.fieldCol}>
          <Text style={styles.fieldLabel}>DISTRICT</Text>
          <Pressable
            onPress={() => openPicker('district')}
            accessibilityRole="button"
            accessibilityLabel={`Filter by District, current selection ${selectedDistrict || 'All Districts'}`}
            style={[
              styles.dropdownTrigger,
              selectedDistrict ? styles.dropdownTriggerActive : null,
              districts.length === 0 && styles.dropdownTriggerDisabled,
            ]}
            disabled={districts.length === 0}
          >
            <Text
              style={[
                styles.dropdownValue,
                !selectedDistrict && styles.dropdownPlaceholder,
              ]}
              numberOfLines={1}
            >
              {selectedDistrict ||
                (districts.length === 0 ? 'No districts' : 'All Districts')}
            </Text>
            <Feather
              name="chevron-down"
              size={16}
              color={selectedDistrict ? C.forestDeep : C.muted}
            />
          </Pressable>
        </View>
      </View>

      {/* Row 2: Taluk dropdown (φ primary 61.8%) + Pincode optional (φ secondary 38.2%) */}
      <View style={[styles.gridRow, styles.gridRowSpaced]}>
        <View style={styles.fieldColPrimary}>
          <Text style={styles.fieldLabel}>{talukLabel.toUpperCase()}</Text>
          <Pressable
            onPress={() => openPicker('taluk')}
            accessibilityRole="button"
            accessibilityLabel={`Filter by ${talukLabel}, current selection ${selectedTaluk || 'All Taluks'}`}
            style={[
              styles.dropdownTrigger,
              selectedTaluk ? styles.dropdownTriggerActive : null,
              taluks.length === 0 && styles.dropdownTriggerDisabled,
            ]}
            disabled={taluks.length === 0}
          >
            <Text
              style={[
                styles.dropdownValue,
                !selectedTaluk && styles.dropdownPlaceholder,
              ]}
              numberOfLines={1}
            >
              {selectedTaluk ||
                (taluks.length === 0 ? 'No taluks' : 'All Taluks')}
            </Text>
            <Feather
              name="chevron-down"
              size={16}
              color={selectedTaluk ? C.forestDeep : C.muted}
            />
          </Pressable>
        </View>

        <View style={styles.fieldColSecondary}>
          <View style={styles.pincodeLabelRow}>
            <Text style={styles.fieldLabel}>PINCODE</Text>
            <Text style={styles.optionalTag}>OPT</Text>
          </View>
          <View
            style={[
              styles.pincodeInputBox,
              pincode.trim().length > 0 && styles.dropdownTriggerActive,
            ]}
          >
            <TextInput
              value={pincode}
              onChangeText={handlePincodeInput}
              placeholder="e.g. 577432"
              placeholderTextColor={C.placeholderMuted}
              keyboardType="numeric"
              maxLength={6}
              style={styles.pincodeInput}
              accessibilityLabel="Filter by pincode, optional"
              returnKeyType="done"
            />
            {pincode.length > 0 ? (
              <Pressable
                onPress={() => onChangePincode('')}
                accessibilityRole="button"
                accessibilityLabel="Clear pincode"
                hitSlop={8}
              >
                <Feather name="x" size={14} color={C.mutedStrong} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      {/* Active filter tags strip */}
      {activeTags.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.activeTagsRow}
        >
          {activeTags.map((tag) => (
            <Pressable
              key={tag.key}
              onPress={tag.onRemove}
              accessibilityRole="button"
              accessibilityLabel={`Remove filter ${tag.label}`}
              style={styles.activeTag}
            >
              <Text style={styles.activeTagText}>{tag.label}</Text>
              <Feather name="x" size={12} color={C.accentText} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {/* Cross-platform accessible dropdown modal */}
      <Modal
        visible={openField !== null}
        transparent
        animationType="fade"
        onRequestClose={closePicker}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closePicker}
            accessibilityLabel="Close dropdown"
          />
          {activeConfig ? (
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <View style={styles.modalTitleWrap}>
                  <Text style={styles.modalEyebrow}>FILTER BY LOCATION</Text>
                  <Text style={styles.modalTitle}>{activeConfig.title}</Text>
                </View>
                <Pressable
                  onPress={closePicker}
                  accessibilityRole="button"
                  accessibilityLabel="Close picker"
                  style={styles.modalCloseBtn}
                >
                  <Feather name="x" size={18} color={C.forestDeep} />
                </Pressable>
              </View>

              {activeConfig.options.length > 5 ? (
                <View style={styles.modalSearchBox}>
                  <Feather name="search" size={15} color={C.muted} />
                  <TextInput
                    value={modalQuery}
                    onChangeText={setModalQuery}
                    placeholder="Type to filter list..."
                    placeholderTextColor={C.placeholderMuted}
                    style={styles.modalSearchInput}
                    autoFocus={false}
                  />
                  {modalQuery.length > 0 ? (
                    <Pressable
                      onPress={() => setModalQuery('')}
                      hitSlop={8}
                      accessibilityRole="button"
                    >
                      <Feather name="x" size={14} color={C.muted} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              <ScrollView
                style={styles.modalList}
                contentContainerStyle={styles.modalListContent}
                keyboardShouldPersistTaps="handled"
              >
                {/* Reset / All option */}
                <Pressable
                  onPress={() => {
                    activeConfig.onSelect('');
                    closePicker();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !activeConfig.selected }}
                  style={[
                    styles.modalOption,
                    !activeConfig.selected && styles.modalOptionActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modalOptionText,
                      !activeConfig.selected && styles.modalOptionTextActive,
                    ]}
                  >
                    {activeConfig.allLabel}
                  </Text>
                  {!activeConfig.selected ? (
                    <Feather name="check" size={16} color={C.forestDeep} />
                  ) : null}
                </Pressable>

                {filteredModalOptions.length === 0 ? (
                  <View style={styles.modalEmpty}>
                    <Text style={styles.modalEmptyText}>
                      No matching locations found.
                    </Text>
                  </View>
                ) : (
                  filteredModalOptions.map((opt) => {
                    const isSelected = activeConfig.selected === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => {
                          activeConfig.onSelect(opt.value);
                          closePicker();
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        style={[
                          styles.modalOption,
                          isSelected && styles.modalOptionActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.modalOptionText,
                            isSelected && styles.modalOptionTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {opt.value}
                        </Text>
                        <View style={styles.modalOptionRight}>
                          {typeof opt.count === 'number' ? (
                            <View
                              style={[
                                styles.countBadge,
                                isSelected && styles.countBadgeActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.countBadgeText,
                                  isSelected && styles.countBadgeTextActive,
                                ]}
                              >
                                {opt.count}
                              </Text>
                            </View>
                          ) : null}
                          {isSelected ? (
                            <Feather
                              name="check"
                              size={16}
                              color={C.forestDeep}
                            />
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  containerCompact: {
    marginTop: GOLDEN_SPACING.xs,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: GOLDEN_SPACING.xs,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xxs + 2,
  },
  headerLabel: {
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  optionalHint: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '600',
  },
  clearAllText: {
    color: C.red,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  gridRow: {
    flexDirection: 'row',
    gap: GOLDEN_SPACING.xs,
  },
  gridRowSpaced: {
    marginTop: GOLDEN_SPACING.xs,
  },
  fieldCol: {
    flex: 1,
    minWidth: 0,
  },
  fieldColPrimary: {
    flex: GOLDEN_LAYOUT.primaryFlex, // 61.8%
    minWidth: 0,
  },
  fieldColSecondary: {
    flex: GOLDEN_LAYOUT.secondaryFlex, // 38.2%
    minWidth: 0,
  },
  fieldLabel: {
    color: C.mutedStrong,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: GOLDEN_SPACING.xxs,
  },
  pincodeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: GOLDEN_SPACING.xxs,
  },
  optionalTag: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  dropdownTrigger: {
    minHeight: GOLDEN_LAYOUT.controlHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: GOLDEN_SPACING.xs,
    backgroundColor: C.background,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_RADII.sm,
    paddingHorizontal: GOLDEN_SPACING.sm,
  },
  dropdownTriggerActive: {
    backgroundColor: C.accentLight,
    borderColor: C.accentStrong,
  },
  dropdownTriggerDisabled: {
    opacity: 0.55,
  },
  dropdownValue: {
    flex: 1,
    minWidth: 0,
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.body,
    fontWeight: '700',
  },
  dropdownPlaceholder: {
    color: C.mutedStrong,
    fontWeight: '600',
  },
  pincodeInputBox: {
    minHeight: GOLDEN_LAYOUT.controlHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xxs,
    backgroundColor: C.background,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_RADII.sm,
    paddingHorizontal: GOLDEN_SPACING.sm - 2,
  },
  pincodeInput: {
    flex: 1,
    minWidth: 0,
    color: C.forestDeep,
    fontSize: GOLDEN_TYPE_SCALE.body,
    fontWeight: '700',
    paddingVertical: GOLDEN_SPACING.xs,
  },
  activeTagsRow: {
    flexDirection: 'row',
    gap: GOLDEN_SPACING.xs,
    marginTop: GOLDEN_SPACING.sm,
    paddingVertical: 2,
  },
  activeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xxs + 2,
    backgroundColor: C.accent,
    borderRadius: GOLDEN_RADII.pill,
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xxs + 2,
  },
  activeTagText: {
    color: C.accentText,
    fontSize: GOLDEN_TYPE_SCALE.caption,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 39, 24, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: GOLDEN_SPACING.md,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '78%',
    backgroundColor: C.surface,
    borderRadius: GOLDEN_RADII.md,
    borderWidth: 1,
    borderColor: C.border,
    padding: GOLDEN_SPACING.md,
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: GOLDEN_SPACING.xs },
    shadowOpacity: 0.18,
    shadowRadius: GOLDEN_SPACING.md,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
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
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: GOLDEN_RADII.sm,
    backgroundColor: C.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearchBox: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xs,
    backgroundColor: C.background,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_RADII.sm,
    paddingHorizontal: GOLDEN_SPACING.sm,
    marginBottom: GOLDEN_SPACING.sm,
  },
  modalSearchInput: {
    flex: 1,
    minWidth: 0,
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.body,
    paddingVertical: GOLDEN_SPACING.xs,
  },
  modalList: {
    maxHeight: 340,
  },
  modalListContent: {
    gap: GOLDEN_SPACING.xs,
    paddingBottom: GOLDEN_SPACING.xs,
  },
  modalOption: {
    minHeight: GOLDEN_LAYOUT.minTouchHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: GOLDEN_SPACING.sm,
    paddingVertical: GOLDEN_SPACING.xs + 2,
    borderRadius: GOLDEN_RADII.sm,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
  },
  modalOptionActive: {
    backgroundColor: C.accentLight,
    borderColor: C.accentStrong,
  },
  modalOptionText: {
    flex: 1,
    minWidth: 0,
    color: C.text,
    fontSize: GOLDEN_TYPE_SCALE.body,
    fontWeight: '700',
    paddingRight: GOLDEN_SPACING.xs,
  },
  modalOptionTextActive: {
    color: C.forestDeep,
    fontWeight: '900',
  },
  modalOptionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GOLDEN_SPACING.xs,
  },
  countBadge: {
    backgroundColor: C.surface,
    borderRadius: GOLDEN_RADII.pill,
    paddingHorizontal: GOLDEN_SPACING.xs,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: C.border,
  },
  countBadgeActive: {
    backgroundColor: C.accent,
    borderColor: C.accentStrong,
  },
  countBadgeText: {
    color: C.mutedStrong,
    fontSize: GOLDEN_TYPE_SCALE.micro,
    fontWeight: '800',
  },
  countBadgeTextActive: {
    color: C.accentText,
  },
  modalEmpty: {
    paddingVertical: GOLDEN_SPACING.md,
    alignItems: 'center',
  },
  modalEmptyText: {
    color: C.muted,
    fontSize: GOLDEN_TYPE_SCALE.body,
  },
});
