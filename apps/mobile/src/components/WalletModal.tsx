import React, { useState } from 'react';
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

const C = designTokens.colors;

export type UserTier = 'free' | 'pro';
type WalletTab = 'topup' | 'plans' | 'free';

type Props = {
  visible: boolean;
  onClose: () => void;
  balance: number;
  tier: UserTier;
  onAddMoney: (amount: number, method: string) => void;
  onSelectTier: (tier: UserTier) => void;
};

const TOPUP_PRESETS = [
  { amount: 99, bonus: 'Starter' },
  { amount: 299, bonus: '+₹20 Bonus' },
  { amount: 499, bonus: '+₹50 Bonus' },
  { amount: 999, bonus: '+₹120 Bonus' },
];

const PAYMENT_METHODS = [
  { id: 'upi', label: 'UPI (GPay / PhonePe)', icon: 'smartphone' as const },
  { id: 'card', label: 'Debit / Credit Card', icon: 'credit-card' as const },
  { id: 'netbanking', label: 'NetBanking / RuPay', icon: 'globe' as const },
];

export function WalletModal({
  visible,
  onClose,
  balance,
  tier,
  onAddMoney,
  onSelectTier,
}: Props) {
  const [activeSection, setActiveSection] = useState<WalletTab>('topup');
  const [selectedAmount, setSelectedAmount] = useState<number>(299);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('upi');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [feedback, setFeedback] = useState<string>('');

  const effectiveAmount = customAmount.trim()
    ? Math.max(0, Number.parseInt(customAmount.replace(/[^0-9]/g, ''), 10) || 0)
    : selectedAmount;

  const handleConfirmTopUp = () => {
    if (effectiveAmount <= 0) {
      setFeedback('Enter a valid amount above ₹0.');
      return;
    }
    const methodLabel =
      PAYMENT_METHODS.find((m) => m.id === paymentMethod)?.label ?? 'UPI';
    onAddMoney(effectiveAmount, methodLabel);
    setCustomAmount('');
    setFeedback(`₹${effectiveAmount.toLocaleString('en-IN')} added to wallet (UI Preview).`);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View>
              <Text style={styles.eyebrow}>KRUSHIK WALLET &amp; PLANS</Text>
              <Text style={styles.title}>Balance &amp; Membership</Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close wallet"
              style={styles.closeBtn}
            >
              <Feather name="x" size={18} color={C.text} />
            </Pressable>
          </View>

          <View style={styles.balanceBanner}>
            <View>
              <Text style={styles.balanceLabel}>AVAILABLE WALLET BALANCE</Text>
              <Text style={styles.balanceValue}>
                ₹{balance.toLocaleString('en-IN')}
              </Text>
              <Text style={styles.balanceHint}>
                UI Preview · Payments not connected yet
              </Text>
            </View>
            <View
              style={[
                styles.tierBadge,
                tier === 'pro' ? styles.tierBadgePro : styles.tierBadgeFree,
              ]}
            >
              <Text
                style={[
                  styles.tierBadgeText,
                  tier === 'pro' ? styles.tierBadgeTextPro : styles.tierBadgeTextFree,
                ]}
              >
                {tier === 'pro' ? '★ PRO PLAN' : 'FREE PLAN'}
              </Text>
            </View>
          </View>

          <View style={styles.tabRow}>
            {(
              [
                { key: 'topup', label: 'Top-Up Money' },
                { key: 'plans', label: 'Paid Plans' },
                { key: 'free', label: 'Free Tier' },
              ] as const
            ).map((tab) => {
              const active = activeSection === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => {
                    setActiveSection(tab.key);
                    setFeedback('');
                  }}
                  accessibilityRole="button"
                  style={[styles.tabPill, active && styles.tabPillActive]}
                >
                  <Text
                    style={[styles.tabText, active && styles.tabTextActive]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {activeSection === 'topup' ? (
              <View>
                <Text style={styles.sectionLabel}>SELECT TOP-UP AMOUNT</Text>
                <View style={styles.presetGrid}>
                  {TOPUP_PRESETS.map((preset) => {
                    const selected =
                      !customAmount.trim() && selectedAmount === preset.amount;
                    return (
                      <Pressable
                        key={preset.amount}
                        onPress={() => {
                          setSelectedAmount(preset.amount);
                          setCustomAmount('');
                          setFeedback('');
                        }}
                        accessibilityRole="button"
                        style={[
                          styles.presetCard,
                          selected && styles.presetCardActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetAmount,
                            selected && styles.presetAmountActive,
                          ]}
                        >
                          ₹{preset.amount}
                        </Text>
                        <Text
                          style={[
                            styles.presetBonus,
                            selected && styles.presetBonusActive,
                          ]}
                        >
                          {preset.bonus}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.sectionLabel, { marginTop: 12 }]}>
                  OR ENTER CUSTOM AMOUNT (₹)
                </Text>
                <TextInput
                  value={customAmount}
                  onChangeText={(val) => {
                    setCustomAmount(val);
                    setFeedback('');
                  }}
                  placeholder="e.g. 1500"
                  placeholderTextColor={C.placeholderMuted}
                  keyboardType="numeric"
                  style={styles.input}
                />

                <Text style={[styles.sectionLabel, { marginTop: 14 }]}>
                  PAYMENT METHOD
                </Text>
                <View style={{ gap: 8, marginTop: 6 }}>
                  {PAYMENT_METHODS.map((method) => {
                    const active = paymentMethod === method.id;
                    return (
                      <Pressable
                        key={method.id}
                        onPress={() => setPaymentMethod(method.id)}
                        accessibilityRole="button"
                        style={[
                          styles.methodRow,
                          active && styles.methodRowActive,
                        ]}
                      >
                        <Feather
                          name={method.icon}
                          size={16}
                          color={active ? C.forestDeep : C.muted}
                        />
                        <Text
                          style={[
                            styles.methodText,
                            active && styles.methodTextActive,
                          ]}
                        >
                          {method.label}
                        </Text>
                        <Feather
                          name={active ? 'check-circle' : 'circle'}
                          size={16}
                          color={active ? C.green : C.muted}
                        />
                      </Pressable>
                    );
                  })}
                </View>

                <Pressable
                  onPress={handleConfirmTopUp}
                  accessibilityRole="button"
                  style={styles.primaryCta}
                >
                  <Text style={styles.primaryCtaText}>
                    Add ₹{effectiveAmount.toLocaleString('en-IN')} to Wallet
                  </Text>
                </Pressable>
              </View>
            ) : activeSection === 'plans' ? (
              <View>
                <View style={styles.cycleToggle}>
                  <Pressable
                    onPress={() => setBillingCycle('monthly')}
                    accessibilityRole="button"
                    style={[
                      styles.cycleBtn,
                      billingCycle === 'monthly' && styles.cycleBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.cycleText,
                        billingCycle === 'monthly' && styles.cycleTextActive,
                      ]}
                    >
                      Monthly
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setBillingCycle('yearly')}
                    accessibilityRole="button"
                    style={[
                      styles.cycleBtn,
                      billingCycle === 'yearly' && styles.cycleBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.cycleText,
                        billingCycle === 'yearly' && styles.cycleTextActive,
                      ]}
                    >
                      Yearly (Save 37%)
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.planCardPro}>
                  <View style={styles.planTop}>
                    <View>
                      <Text style={styles.planTag}>MOST POPULAR FOR FARMERS</Text>
                      <Text style={styles.planTitle}>Krushik Pro</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.planPrice}>
                        {billingCycle === 'monthly' ? '₹199' : '₹1,499'}
                      </Text>
                      <Text style={styles.planPeriod}>
                        /{billingCycle === 'monthly' ? 'month' : 'year'}
                      </Text>
                    </View>
                  </View>

                  {[
                    'Unlimited AI voice & chat crop advisor',
                    '7, 15 & 30-day mandi price forecasts',
                    'Instant WhatsApp & SMS price spike alerts',
                    'Direct verified buyer & FPO connections',
                    'Priority agronomy & soil health support',
                  ].map((perk) => (
                    <View key={perk} style={styles.perkRow}>
                      <Feather name="check" size={14} color={C.accent} />
                      <Text style={styles.perkTextPro}>{perk}</Text>
                    </View>
                  ))}

                  <Pressable
                    onPress={() => {
                      onSelectTier('pro');
                      setFeedback('Switched to Krushik Pro (UI Preview).');
                    }}
                    accessibilityRole="button"
                    style={styles.proBtn}
                  >
                    <Text style={styles.proBtnText}>
                      {tier === 'pro' ? '✓ Active Plan (Pro)' : 'Upgrade to Pro'}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.planCardFpo}>
                  <View style={styles.planTop}>
                    <View>
                      <Text style={styles.planTagLight}>TRADERS &amp; FPOs</Text>
                      <Text style={styles.planTitleDark}>Krushik Mandi Biz</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.planPriceDark}>₹799</Text>
                      <Text style={styles.planPeriodDark}>/month</Text>
                    </View>
                  </View>
                  <Text style={styles.planDescDark}>
                    Multi-mandi bulk analytics, exportable CSV/PDF reports, and up to 10 team seats.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.planCardFree}>
                <Text style={styles.planTagLight}>ALWAYS FREE FOR FARMERS</Text>
                <Text style={styles.planTitleDark}>Free User Plan — ₹0</Text>
                <Text style={styles.planDescDark}>
                  Essential market intelligence at zero cost, even offline.
                </Text>

                {[
                  'Daily verified APMC & MAMCOS mandi prices',
                  'Save up to 5 crops in your Watchlist',
                  '5 AI Assistant questions per day',
                  'Basic historical price comparison graph',
                ].map((perk) => (
                  <View key={perk} style={styles.perkRow}>
                    <Feather name="check-circle" size={14} color={C.green} />
                    <Text style={styles.perkTextDark}>{perk}</Text>
                  </View>
                ))}

                <Pressable
                  onPress={() => {
                    onSelectTier('free');
                    setFeedback('Free Plan selected (UI Preview).');
                  }}
                  accessibilityRole="button"
                  style={styles.freeBtn}
                >
                  <Text style={styles.freeBtnText}>
                    {tier === 'free' ? '✓ Current Plan (Free)' : 'Switch to Free Plan'}
                  </Text>
                </Pressable>
              </View>
            )}

            {feedback ? (
              <View style={styles.feedbackBox}>
                <Text style={styles.feedbackText}>{feedback}</Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 39, 24, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    maxHeight: '88%',
    backgroundColor: C.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 24,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  eyebrow: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  title: {
    color: C.text,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceBanner: {
    backgroundColor: C.forestDeep,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  balanceLabel: {
    color: C.greenTextLight,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  balanceValue: {
    color: C.white,
    fontSize: 28,
    fontWeight: '900',
    marginTop: 4,
  },
  balanceHint: {
    color: C.greenTextMuted,
    fontSize: 9,
    marginTop: 3,
  },
  tierBadge: {
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tierBadgeFree: {
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  tierBadgePro: {
    backgroundColor: C.accent,
  },
  tierBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  tierBadgeTextFree: {
    color: C.white,
  },
  tierBadgeTextPro: {
    color: C.accentText,
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 4,
    marginBottom: 14,
    gap: 4,
  },
  tabPill: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  tabPillActive: {
    backgroundColor: C.forestDeep,
  },
  tabText: {
    color: C.muted,
    fontSize: 11,
    fontWeight: '800',
  },
  tabTextActive: {
    color: C.white,
  },
  scrollBody: {
    paddingBottom: 16,
  },
  sectionLabel: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetCard: {
    width: '48.5%',
    backgroundColor: C.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
  },
  presetCardActive: {
    backgroundColor: C.accentLight,
    borderColor: C.green,
  },
  presetAmount: {
    color: C.text,
    fontSize: 18,
    fontWeight: '900',
  },
  presetAmountActive: {
    color: C.forestDeep,
  },
  presetBonus: {
    color: C.muted,
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  presetBonusActive: {
    color: C.green,
  },
  input: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    paddingHorizontal: 12,
    color: C.text,
    fontSize: 14,
    fontWeight: '700',
  },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  methodRowActive: {
    backgroundColor: C.accentLight,
    borderColor: C.green,
  },
  methodText: {
    flex: 1,
    color: C.text,
    fontSize: 12,
    fontWeight: '700',
  },
  methodTextActive: {
    fontWeight: '900',
  },
  primaryCta: {
    marginTop: 16,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaText: {
    color: C.accentText,
    fontSize: 13,
    fontWeight: '900',
  },
  cycleToggle: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  cycleBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cycleBtnActive: {
    backgroundColor: C.accentLight,
    borderColor: C.green,
  },
  cycleText: {
    color: C.muted,
    fontSize: 11,
    fontWeight: '800',
  },
  cycleTextActive: {
    color: C.forestDeep,
    fontWeight: '900',
  },
  planCardPro: {
    backgroundColor: C.forestDeep,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  planTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  planTag: {
    color: C.accent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  planTitle: {
    color: C.white,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  planPrice: {
    color: C.white,
    fontSize: 22,
    fontWeight: '900',
  },
  planPeriod: {
    color: C.greenTextLight,
    fontSize: 10,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 7,
  },
  perkTextPro: {
    color: C.greenTextBright,
    fontSize: 12,
    flex: 1,
  },
  proBtn: {
    marginTop: 10,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proBtnText: {
    color: C.accentText,
    fontSize: 13,
    fontWeight: '900',
  },
  planCardFpo: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 15,
  },
  planCardFree: {
    backgroundColor: C.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
  },
  planTagLight: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  planTitleDark: {
    color: C.text,
    fontSize: 17,
    fontWeight: '900',
    marginTop: 2,
  },
  planPriceDark: {
    color: C.forestDeep,
    fontSize: 20,
    fontWeight: '900',
  },
  planPeriodDark: {
    color: C.muted,
    fontSize: 10,
  },
  planDescDark: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 12,
  },
  perkTextDark: {
    color: C.text,
    fontSize: 12,
    flex: 1,
  },
  freeBtn: {
    marginTop: 10,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: C.accentLight,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  freeBtnText: {
    color: C.forestDeep,
    fontSize: 12,
    fontWeight: '900',
  },
  feedbackBox: {
    marginTop: 12,
    backgroundColor: C.accentLight,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.greenBorder,
    padding: 11,
  },
  feedbackText: {
    color: C.accentText,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
});
