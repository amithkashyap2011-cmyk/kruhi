import React, { useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { designTokens } from '../theme/tokens';
import { GOLDEN_RATIO } from '../theme/goldenRatio';

type ModuleKind = 'Trade' | 'Marketplace' | 'Help';

type Props = {
  kind: ModuleKind;
  onNavigate?: (tab: string) => void;
};

const C = designTokens.colors;
const GAP = Math.round(13 * GOLDEN_RATIO);

const CONTENT: Record<
  ModuleKind,
  {
    eyebrow: string;
    title: string;
    description: string;
    features: {
      icon: string;
      title: string;
      description: string;
      status: string;
    }[];
  }
> = {
  Trade: {
    eyebrow: 'KRUSHIK AI • COMMERCE',
    title: 'Trade with clarity.',
    description:
      'Connect with buyers and sellers, explore physical commodity opportunities and keep your negotiations organised.',
    features: [
      {
        icon: '🌾',
        title: 'Sell your produce',
        description:
          'Prepare a crop listing with quantity, quality, location and expected price.',
        status: 'Preview',
      },
      {
        icon: '🛒',
        title: 'Find produce',
        description:
          'Explore produce opportunities and contact sellers.',
        status: 'Preview',
      },
      {
        icon: '🤝',
        title: 'Offers & enquiries',
        description:
          'Review buyer enquiries and negotiate physical transactions.',
        status: 'Preview',
      },
      {
        icon: '📋',
        title: 'Orders & history',
        description:
          'Track order progress and keep a record of completed transactions.',
        status: 'Preview',
      },
    ],
  },

  Marketplace: {
    eyebrow: 'KRUSHIK AI • MARKETPLACE',
    title: 'Everything for your farm.',
    description:
      'Discover agricultural inputs, equipment and services in one organised marketplace.',
    features: [
      {
        icon: '🌱',
        title: 'Seeds & saplings',
        description:
          'Explore seed varieties and planting materials.',
        status: 'Preview',
      },
      {
        icon: '🧪',
        title: 'Fertilizers & crop care',
        description:
          'Browse nutrients and crop-protection products.',
        status: 'Preview',
      },
      {
        icon: '🚜',
        title: 'Machinery & equipment',
        description:
          'Explore tools, implements and farm machinery.',
        status: 'Preview',
      },
      {
        icon: '🐄',
        title: 'Livestock & animal products',
        description:
          'Discover livestock-related listings and supplies.',
        status: 'Preview',
      },
    ],
  },

  Help: {
    eyebrow: 'KRUSHIK AI • FARMER SUPPORT',
    title: 'Support for every season.',
    description:
      'Find useful agricultural guidance, learning resources and access to specialist support.',
    features: [
      {
        icon: '🩺',
        title: 'Veterinary support',
        description:
          'Find animal-health support and request an appointment.',
        status: 'Preview',
      },
      {
        icon: '🌿',
        title: 'Agriculture experts',
        description:
          'Connect with agronomists and crop specialists.',
        status: 'Preview',
      },
      {
        icon: '📚',
        title: 'Guides & learning',
        description:
          'Explore cultivation guides and practical farming knowledge.',
        status: 'Preview',
      },
      {
        icon: '🏛️',
        title: 'Government schemes',
        description:
          'Find information about agricultural schemes and support.',
        status: 'Preview',
      },
    ],
  },
};

export function SuperAppModuleScreen({ kind, onNavigate }: Props) {
  const content = CONTENT[kind];
  const [farmerName, setFarmerName] = useState('');
  const [village, setVillage] = useState('');
  const [contactInput, setContactInput] = useState('');
  const [message, setMessage] = useState('');
  const [sentNotice, setSentNotice] = useState('');

  const supportPhone = process.env.EXPO_PUBLIC_SUPPORT_PHONE || '';
  const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || '';

  const handleSendInquiry = async () => {
    const summary = [
      'KRUSHIK AI — Farmer Support Request',
      farmerName.trim() ? `Name: ${farmerName.trim()}` : null,
      village.trim() ? `Village / Taluk: ${village.trim()}` : null,
      contactInput.trim() ? `Phone / Contact: ${contactInput.trim()}` : null,
      message.trim() ? `Question: ${message.trim()}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    if (!message.trim() && !contactInput.trim()) {
      setSentNotice('Please enter your phone number or question first.');
      return;
    }

    if (supportEmail) {
      const mailUrl = `mailto:${supportEmail}?subject=${encodeURIComponent('KRUSHIK AI Farmer Support')}&body=${encodeURIComponent(summary)}`;
      await Linking.openURL(mailUrl).catch(() => Share.share({ message: summary }));
    } else {
      await Share.share({ message: summary });
    }
    setSentNotice('Your support message is ready to send.');
  };

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>{content.eyebrow}</Text>
        <Text style={styles.heroTitle}>{content.title}</Text>
        <Text style={styles.heroDescription}>
          {content.description}
        </Text>

        <View style={styles.heroFoot}>
          <Text style={styles.heroFootText}>
            One connected farming platform
          </Text>
          <Text style={styles.heroMark}>✦</Text>
        </View>
      </View>

      {kind === 'Help' ? (
        <View style={styles.featureCard}>
          <Text style={styles.featureTitle}>Contact & Farmer Support</Text>
          <Text style={styles.featureDescription}>
            Need help understanding mandi prices, crops, or how to use the app? Reach out below or ask the AI Assistant.
          </Text>

          {onNavigate ? (
            <Pressable
              onPress={() => onNavigate('Assistant')}
              accessibilityRole="button"
              style={styles.contactPrimaryBtn}
            >
              <Text style={styles.contactPrimaryBtnText}>Ask KRUSHIK AI Assistant</Text>
            </Pressable>
          ) : null}

          {supportPhone ? (
            <Pressable
              onPress={() => void Linking.openURL(`tel:${supportPhone}`)}
              accessibilityRole="button"
              style={styles.contactSecondaryBtn}
            >
              <Text style={styles.contactSecondaryBtnText}>Call Support: {supportPhone}</Text>
            </Pressable>
          ) : null}

          {supportEmail ? (
            <Pressable
              onPress={() => void Linking.openURL(`mailto:${supportEmail}`)}
              accessibilityRole="button"
              style={styles.contactSecondaryBtn}
            >
              <Text style={styles.contactSecondaryBtnText}>Email: {supportEmail}</Text>
            </Pressable>
          ) : null}

          <Text style={styles.contactFieldLabel}>YOUR NAME</Text>
          <TextInput
            value={farmerName}
            onChangeText={setFarmerName}
            placeholder="Enter your name"
            placeholderTextColor={C.placeholderMuted}
            style={styles.contactInput}
          />

          <Text style={styles.contactFieldLabel}>VILLAGE / TALUK</Text>
          <TextInput
            value={village}
            onChangeText={setVillage}
            placeholder="e.g. Thirthahalli, Shivamogga"
            placeholderTextColor={C.placeholderMuted}
            style={styles.contactInput}
          />

          <Text style={styles.contactFieldLabel}>PHONE NUMBER</Text>
          <TextInput
            value={contactInput}
            onChangeText={setContactInput}
            placeholder="10-digit mobile number"
            placeholderTextColor={C.placeholderMuted}
            keyboardType="phone-pad"
            style={styles.contactInput}
          />

          <Text style={styles.contactFieldLabel}>HOW CAN WE HELP?</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="Write your question or feedback..."
            placeholderTextColor={C.placeholderMuted}
            multiline
            style={[styles.contactInput, { minHeight: 74, textAlignVertical: 'top' }]}
          />

          <Pressable
            onPress={() => void handleSendInquiry()}
            accessibilityRole="button"
            style={styles.contactSendBtn}
          >
            <Text style={styles.contactSendBtnText}>Send Support Message</Text>
          </Pressable>

          {sentNotice ? (
            <Text style={[styles.featureDescription, { marginTop: 8, color: C.green, fontWeight: '700' }]}>
              {sentNotice}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.sectionHeading}>
        <View>
          <Text style={styles.sectionTitle}>
            Explore {kind}
          </Text>
          <Text style={styles.sectionSubtitle}>
            Tools and services for your farming journey
          </Text>
        </View>
      </View>

      {content.features.map((feature, index) => (
        <View key={feature.title} style={styles.featureCard}>
          <View style={styles.featureTop}>
            <View style={styles.featureIcon}>
              <Text style={styles.featureEmoji}>
                {feature.icon}
              </Text>
            </View>

            <View style={styles.previewTag}>
              <Text style={styles.previewText}>
                {feature.status}
              </Text>
            </View>
          </View>

          <Text style={styles.featureTitle}>
            {feature.title}
          </Text>

          <Text style={styles.featureDescription}>
            {feature.description}
          </Text>

          <View style={styles.featureFooter}>
            <Text style={styles.featureNumber}>
              {`0${index + 1}`}
            </Text>
            <Text style={styles.comingSoon}>
              Service integration pending
            </Text>
          </View>
        </View>
      ))}

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>
          Built for real farm decisions
        </Text>
        <Text style={styles.noticeText}>
          These service sections are interface previews. Listings,
          enquiries, appointments and transactions will be enabled
          when their backend services are connected.
        </Text>
      </View>
    </View>
  );
}

type SecondaryNavProps = {
  activeTab: string;
  onNavigate: (tab: string) => void;
};

const SECONDARY_ITEMS = [
  { name: 'Trade', symbol: '⇄' },
  { name: 'Marketplace', symbol: '▣' },
  { name: 'Watchlist', symbol: '☆' },
  { name: 'Alerts', symbol: '♧' },
  { name: 'Assistant', symbol: '✦' },
];

export function SuperAppSecondaryNav({
  activeTab,
  onNavigate,
}: SecondaryNavProps) {
  return (
    <View style={styles.secondaryNav}>
      {SECONDARY_ITEMS.map((item) => {
        const active = activeTab === item.name;

        return (
          <Pressable
            key={item.name}
            onPress={() => onNavigate(item.name)}
            style={[
              styles.secondaryItem,
              active && styles.secondaryItemActive,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.name}
          >
            <Text
              style={[
                styles.secondarySymbol,
                active && styles.secondaryTextActive,
              ]}
            >
              {item.symbol}
            </Text>

            <Text
              numberOfLines={1}
              style={[
                styles.secondaryLabel,
                active && styles.secondaryTextActive,
              ]}
            >
              {item.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    flex: 1,
  },

  hero: {
    backgroundColor: C.forestDeep,
    borderRadius: 21,
    padding: GAP,
    marginBottom: 21,
    overflow: 'hidden',
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 5,
  },

  eyebrow: {
    color: C.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 12,
  },

  heroTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    lineHeight: 34,
    fontWeight: '800',
    marginBottom: 9,
  },

  heroDescription: {
    color: '#E7EBDD',
    fontSize: 13,
    lineHeight: 21,
  },

  heroFoot: {
    marginTop: 20,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.17)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  heroFootText: {
    color: '#D8E2CF',
    fontSize: 11,
    fontWeight: '600',
  },

  heroMark: {
    color: C.accent,
    fontSize: 20,
  },

  sectionHeading: {
    marginBottom: 13,
  },

  sectionTitle: {
    color: C.text,
    fontSize: 19,
    fontWeight: '800',
  },

  sectionSubtitle: {
    color: C.muted,
    fontSize: 11,
    marginTop: 4,
    lineHeight: 17,
  },

  featureCard: {
    backgroundColor: C.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    marginBottom: 12,
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },

  featureTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },

  featureIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: C.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  featureEmoji: {
    fontSize: 21,
  },

  previewTag: {
    backgroundColor: C.accentLight,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },

  previewText: {
    color: C.accentText,
    fontSize: 10,
    fontWeight: '800',
  },

  featureTitle: {
    color: C.text,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 5,
  },

  featureDescription: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 19,
  },

  featureFooter: {
    borderTopWidth: 1,
    borderTopColor: C.border,
    marginTop: 13,
    paddingTop: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    rowGap: 6,
  },

  featureNumber: {
    color: C.forestDeep,
    fontSize: 10,
    fontWeight: '800',
  },

  comingSoon: {
    color: C.muted,
    fontSize: 10,
  },

  notice: {
    backgroundColor: C.accentLight,
    borderRadius: 16,
    padding: 15,
    marginTop: 5,
    marginBottom: 8,
  },

  noticeTitle: {
    color: C.accentText,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 6,
  },

  noticeText: {
    color: C.accentText,
    fontSize: 11,
    lineHeight: 18,
  },

  secondaryNav: {
    width: '94%',
    maxWidth: 406,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'stretch',
    marginTop: 5,
    marginBottom: 6,
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },

  secondaryItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 4,
  },

  secondaryItemActive: {
    backgroundColor: C.accentLight,
  },

  secondarySymbol: {
    color: C.muted,
    fontSize: 15,
    fontWeight: '800',
  },

  secondaryLabel: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '700',
    marginTop: 2,
  },

  secondaryTextActive: {
    color: C.accentText,
  },

  contactPrimaryBtn: {
    marginTop: 12,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },

  contactPrimaryBtnText: {
    color: C.accentText,
    fontSize: 12,
    fontWeight: '900',
  },

  contactSecondaryBtn: {
    marginTop: 8,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },

  contactSecondaryBtnText: {
    color: C.forestDeep,
    fontSize: 12,
    fontWeight: '800',
  },

  contactFieldLabel: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginTop: 12,
    marginBottom: 4,
  },

  contactInput: {
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: C.text,
    fontSize: 12,
  },

  contactSendBtn: {
    marginTop: 12,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: C.forestDeep,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },

  contactSendBtnText: {
    color: C.white,
    fontSize: 12,
    fontWeight: '900',
  },
});
