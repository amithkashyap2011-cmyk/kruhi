import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { designTokens } from '../theme/tokens';
import {
  GOLDEN_LAYOUT,
  GOLDEN_SPACING,
  GOLDEN_TYPE_SCALE,
} from '../theme/goldenRatio';

type FarmField = {
  id: string;
  name: string;
  crop: string;
  area: number;
  location: string;
  createdAt: string;
};

const STORAGE_KEY = 'krushik-ai-farm-fields-v1';
const C = designTokens.colors;
const G = GOLDEN_SPACING;
const T = GOLDEN_TYPE_SCALE;

export function FarmManagementScreen() {
  const [fields, setFields] = useState<FarmField[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldName, setFieldName] = useState('');
  const [crop, setCrop] = useState('');
  const [area, setArea] = useState('');
  const [location, setLocation] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadFields() {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored && active) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) setFields(parsed);
        }
      } catch {
        if (active) setError('Your saved fields could not be loaded. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadFields();
    return () => {
      active = false;
    };
  }, []);

  const resetForm = () => {
    setFieldName('');
    setCrop('');
    setArea('');
    setLocation('');
    setError('');
    setShowForm(false);
  };

  const addField = async () => {
    const cleanName = fieldName.trim();
    const cleanCrop = crop.trim();
    const cleanLocation = location.trim();
    const numericArea = Number(area);

    if (!cleanName || !cleanCrop || !area.trim()) {
      setError('Enter a field name, crop and area to continue.');
      return;
    }

    if (!Number.isFinite(numericArea) || numericArea <= 0) {
      setError('Enter a valid area greater than zero.');
      return;
    }

    const newField: FarmField = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: cleanName,
      crop: cleanCrop,
      area: numericArea,
      location: cleanLocation,
      createdAt: new Date().toISOString(),
    };

    setSaving(true);
    setError('');

    try {
      const updated = [newField, ...fields];
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      setFields(updated);
      resetForm();
    } catch {
      setError('Could not save this field. Please check device storage and try again.');
    } finally {
      setSaving(false);
    }
  };

  const deleteField = (field: FarmField) => {
    Alert.alert(
      'Remove field?',
      `Remove "${field.name}" from your farm list?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            const updated = fields.filter(item => item.id !== field.id);
            try {
              await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
              setFields(updated);
            } catch {
              setError('The field could not be removed. Please try again.');
            }
          },
        },
      ],
    );
  };

  const totalArea = fields.reduce((sum, field) => sum + field.area, 0);

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroEyebrowWrap}>
            <Text style={styles.heroEyebrow}>YOUR FARM WORKSPACE</Text>
          </View>
          <Text style={styles.heroIndex}>01 / FARM</Text>
        </View>

        <Text style={styles.heroTitle}>Know your fields.</Text>
        <Text style={styles.heroSubtitle}>
          Keep your land and crop details organised in one place.
        </Text>

        <View style={styles.summaryRow}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryValue}>{fields.length}</Text>
            <Text style={styles.summaryLabel}>REGISTERED FIELDS</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryValue}>
              {totalArea.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </Text>
            <Text style={styles.summaryLabel}>TOTAL AREA · ACRES</Text>
          </View>
        </View>
      </View>

      <View style={styles.sectionHeader}>
        <View style={styles.sectionHeadingWrap}>
          <Text style={styles.sectionTitle}>Your fields</Text>
          <Text style={styles.sectionSubtitle}>
            Register fields to start organising your farm.
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setError('');
            setShowForm(value => !value);
          }}
          style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
        >
          <Text style={styles.addButtonText}>{showForm ? 'Close' : '+ Add field'}</Text>
        </Pressable>
      </View>

      {showForm ? (
        <View style={styles.formCard}>
          <Text style={styles.formTitle}>Register a field</Text>
          <Text style={styles.formDescription}>
            Add the basic details. You can organise more information later.
          </Text>

          <Text style={styles.inputLabel}>FIELD NAME</Text>
          <TextInput
            value={fieldName}
            onChangeText={setFieldName}
            placeholder="e.g. North Farm"
            placeholderTextColor={C.muted}
            style={styles.input}
            maxLength={60}
          />

          <Text style={styles.inputLabel}>CROP</Text>
          <TextInput
            value={crop}
            onChangeText={setCrop}
            placeholder="e.g. Ragi, Paddy, Tomato"
            placeholderTextColor={C.muted}
            style={styles.input}
            maxLength={60}
          />

          <Text style={styles.inputLabel}>AREA (ACRES)</Text>
          <TextInput
            value={area}
            onChangeText={setArea}
            placeholder="e.g. 2.5"
            placeholderTextColor={C.muted}
            keyboardType="decimal-pad"
            style={styles.input}
          />

          <Text style={styles.inputLabel}>LOCATION (OPTIONAL)</Text>
          <TextInput
            value={location}
            onChangeText={setLocation}
            placeholder="Village, taluk or district"
            placeholderTextColor={C.muted}
            style={styles.input}
            maxLength={100}
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={addField}
            style={({ pressed }) => [
              styles.saveButton,
              pressed && styles.pressed,
              saving && styles.disabledButton,
            ]}
          >
            {saving ? (
              <ActivityIndicator color={C.accentText} />
            ) : (
              <Text style={styles.saveButtonText}>Save field</Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {!showForm && error ? <Text style={styles.errorText}>{error}</Text> : null}

      {loading ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={C.accentStrong} />
          <Text style={styles.loadingText}>Loading your fields…</Text>
        </View>
      ) : fields.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Text style={styles.emptyIconText}>⌂</Text>
          </View>
          <Text style={styles.emptyTitle}>Your farm starts here</Text>
          <Text style={styles.emptyDescription}>
            No fields registered yet. Add your first field to build your farm profile.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowForm(true)}
            style={({ pressed }) => [styles.emptyButton, pressed && styles.pressed]}
          >
            <Text style={styles.emptyButtonText}>Register your first field</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.fieldList}>
          {fields.map((field, index) => (
            <View key={field.id} style={styles.fieldCard}>
              <View style={styles.fieldCardTop}>
                <View style={styles.fieldNumber}>
                  <Text style={styles.fieldNumberText}>
                    {String(fields.length - index).padStart(2, '0')}
                  </Text>
                </View>
                <View style={styles.fieldMain}>
                  <Text style={styles.fieldName}>{field.name}</Text>
                  <Text style={styles.fieldCrop}>{field.crop}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${field.name}`}
                  onPress={() => deleteField(field)}
                  hitSlop={8}
                  style={styles.removeButton}
                >
                  <Text style={styles.removeButtonText}>×</Text>
                </Pressable>
              </View>

              <View style={styles.fieldMetaRow}>
                <View style={styles.fieldMeta}>
                  <Text style={styles.metaLabel}>AREA</Text>
                  <Text style={styles.metaValue}>
                    {field.area.toLocaleString('en-IN', { maximumFractionDigits: 2 })} acres
                  </Text>
                </View>
                <View style={styles.fieldMeta}>
                  <Text style={styles.metaLabel}>LOCATION</Text>
                  <Text style={styles.metaValue}>{field.location || 'Not added'}</Text>
                </View>
              </View>

              <View style={styles.statusRow}>
                <View style={styles.statusDot} />
                <Text style={styles.statusText}>Registered · Monitoring setup pending</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={styles.noteCard}>
        <Text style={styles.noteTitle}>A note about field data</Text>
        <Text style={styles.noteText}>
          These are the details you have registered. Weather, soil readings, irrigation,
          crop health and yield will only appear when reliable data sources or field
          measurements are connected.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: G.lg,
    paddingBottom: G.xl,
  },
  hero: {
    backgroundColor: C.forestDeep,
    borderRadius: GOLDEN_LAYOUT.cardRadius,
    padding: G.lg,
    overflow: 'hidden',
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroEyebrowWrap: {
    backgroundColor: 'rgba(185,207,99,0.16)',
    borderRadius: 30,
    paddingHorizontal: G.sm,
    paddingVertical: G.xs,
  },
  heroEyebrow: {
    color: C.accent,
    fontSize: T.caption,
    fontWeight: '800',
    letterSpacing: 1,
  },
  heroIndex: {
    color: C.accentLight,
    fontSize: T.caption,
    fontWeight: '700',
  },
  heroTitle: {
    color: C.surface,
    fontSize: T.display,
    fontWeight: '800',
    marginTop: G.lg,
  },
  heroSubtitle: {
    color: C.accentLight,
    fontSize: T.body,
    lineHeight: T.body * GOLDEN_LAYOUT.primary + 4,
    marginTop: G.xs,
    maxWidth: 340,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: G.lg,
    paddingTop: G.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  summaryItem: {
    flex: 1,
    gap: G.xxs,
  },
  summaryValue: {
    color: C.accent,
    fontSize: T.heading,
    fontWeight: '800',
  },
  summaryLabel: {
    color: C.accentLight,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  summaryDivider: {
    width: 1,
    height: G.xl,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginHorizontal: G.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: G.sm,
  },
  sectionHeadingWrap: {
    flex: 1,
    gap: G.xxs,
  },
  sectionTitle: {
    color: C.text,
    fontSize: T.section,
    fontWeight: '800',
  },
  sectionSubtitle: {
    color: C.muted,
    fontSize: T.caption,
    lineHeight: T.caption * GOLDEN_LAYOUT.primary + 3,
  },
  addButton: {
    backgroundColor: C.accent,
    paddingHorizontal: G.md,
    paddingVertical: G.sm,
    borderRadius: 30,
    minHeight: 42,
    justifyContent: 'center',
  },
  addButtonText: {
    color: C.accentText,
    fontSize: T.caption,
    fontWeight: '800',
  },
  formCard: {
    backgroundColor: C.surface,
    borderRadius: GOLDEN_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: C.border,
    padding: G.md,
    gap: G.xs,
  },
  formTitle: {
    color: C.text,
    fontSize: T.section,
    fontWeight: '800',
  },
  formDescription: {
    color: C.muted,
    fontSize: T.caption,
    lineHeight: 18,
    marginBottom: G.xs,
  },
  inputLabel: {
    color: C.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: G.xs,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: G.sm,
    paddingVertical: G.xs,
    color: C.text,
    backgroundColor: C.background,
    fontSize: T.body,
  },
  saveButton: {
    minHeight: 48,
    backgroundColor: C.accent,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: G.sm,
  },
  saveButtonText: {
    color: C.accentText,
    fontSize: T.body,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.65,
  },
  errorText: {
    color: '#B42318',
    fontSize: T.caption,
    lineHeight: 18,
    marginTop: G.xs,
  },
  loadingCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_LAYOUT.cardRadius,
    padding: G.xl,
    alignItems: 'center',
    gap: G.sm,
  },
  loadingText: {
    color: C.muted,
    fontSize: T.caption,
  },
  emptyCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_LAYOUT.cardRadius,
    padding: G.lg,
    alignItems: 'center',
    gap: G.sm,
  },
  emptyIcon: {
    width: G.xxl,
    height: G.xxl,
    borderRadius: G.xxl,
    backgroundColor: C.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconText: {
    color: C.accentText,
    fontSize: T.display,
    fontWeight: '800',
  },
  emptyTitle: {
    color: C.text,
    fontSize: T.section,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyDescription: {
    color: C.muted,
    fontSize: T.body,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 320,
  },
  emptyButton: {
    backgroundColor: C.accent,
    borderRadius: 30,
    paddingHorizontal: G.md,
    paddingVertical: G.sm,
    marginTop: G.xs,
  },
  emptyButtonText: {
    color: C.accentText,
    fontSize: T.caption,
    fontWeight: '800',
  },
  fieldList: {
    gap: G.md,
  },
  fieldCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: GOLDEN_LAYOUT.cardRadius,
    padding: G.md,
    gap: G.md,
  },
  fieldCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: G.sm,
  },
  fieldNumber: {
    width: G.xl,
    height: G.xl,
    borderRadius: 14,
    backgroundColor: C.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldNumberText: {
    color: C.accentText,
    fontSize: T.caption,
    fontWeight: '800',
  },
  fieldMain: {
    flex: 1,
    gap: G.xxs,
  },
  fieldName: {
    color: C.text,
    fontSize: T.bodyLarge,
    fontWeight: '800',
  },
  fieldCrop: {
    color: C.muted,
    fontSize: T.caption,
  },
  removeButton: {
    width: G.lg,
    height: G.lg,
    borderRadius: G.lg,
    backgroundColor: C.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeButtonText: {
    color: C.muted,
    fontSize: T.heading,
    lineHeight: T.heading,
  },
  fieldMetaRow: {
    flexDirection: 'row',
    gap: G.md,
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: G.sm,
  },
  fieldMeta: {
    flex: 1,
    gap: G.xxs,
  },
  metaLabel: {
    color: C.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  metaValue: {
    color: C.text,
    fontSize: T.caption,
    fontWeight: '700',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: G.xs,
    backgroundColor: C.background,
    borderRadius: 10,
    paddingHorizontal: G.sm,
    paddingVertical: G.xs,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: C.accentStrong,
  },
  statusText: {
    color: C.muted,
    fontSize: 10,
    fontWeight: '700',
    flexShrink: 1,
  },
  noteCard: {
    backgroundColor: C.accentLight,
    borderRadius: 14,
    padding: G.md,
    gap: G.xs,
  },
  noteTitle: {
    color: C.accentText,
    fontSize: T.caption,
    fontWeight: '800',
  },
  noteText: {
    color: C.accentText,
    fontSize: T.caption,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.82,
  },
});
