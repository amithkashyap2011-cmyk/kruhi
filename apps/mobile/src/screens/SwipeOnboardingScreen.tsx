import React, { useRef, useState } from 'react';

import {
  SafeAreaView,
  View,
  Text,
  Pressable,
  StyleSheet,
  StatusBar,
  ImageBackground,
  Platform,
  useWindowDimensions,
} from 'react-native';

type Props = {
  onComplete: () => void;
};

const slides = [
  {
    tag: 'AGRICULTURAL INTELLIGENCE',
    title: 'A smarter way\nto grow.',
    description:
      'Bring market information and agricultural insights together in one place.',
    panelTitle: 'INTELLIGENCE FOR EVERY ACRE',
    panelText: 'Your agricultural journey starts here.',
  },
  {
    tag: 'VERIFIED MARKET PRICES',
    title: 'Know the value\nof your harvest.',
    description:
      'Explore available mandi prices, market observations and verification details.',
    panelTitle: 'MARKET TRANSPARENCY',
    panelText: 'Understand available prices before making market decisions.',
  },
  {
    tag: 'TRENDS & FORECASTS',
    title: 'See ahead.\nPlan with clarity.',
    description:
      'Explore historical price movements and experimental forecasts with transparent data.',
    panelTitle: 'MAKE INFORMED DECISIONS',
    panelText: 'Turn market information into better agricultural decisions.',
  },
];

export function SwipeOnboardingScreen({ onComplete }: Props) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isWideWeb = Platform.OS === 'web' && windowWidth > 600;

  const frameStyle = isWideWeb
    ? {
        width: Math.min(430, windowWidth - 48),
        height: Math.min(900, windowHeight - 48),
        borderRadius: 32,
        overflow: 'hidden' as const,
      }
    : {
        flex: 1,
        width: '100%' as const,
        height: '100%' as const,
      };

  const [index, setIndex] = useState(0);
  const startX = useRef(0);
  const slide = slides[index];

  const next = () => {
    if (index < slides.length - 1) {
      setIndex(index + 1);
    } else {
      onComplete();
    }
  };

  const previous = () => setIndex((value) => Math.max(0, value - 1));

  return (
    <View style={s.stage}>
      <ImageBackground
      source={require('../../assets/onboarding/indian-farmland.jpg')}
      style={[s.background, frameStyle]}
      imageStyle={s.backgroundImage}
      resizeMode="cover"
    >
      <StatusBar barStyle="light-content" />

      <View style={s.shade} />

      <SafeAreaView style={s.safe}>
        <View
          style={s.container}
          onTouchStart={(event) => {
            startX.current = event.nativeEvent.pageX;
          }}
          onTouchEnd={(event) => {
            const delta = event.nativeEvent.pageX - startX.current;

            if (delta < -55) {
              setIndex((value) => Math.min(2, value + 1));
            } else if (delta > 55) {
              previous();
            }
          }}
        >
          <View style={s.header}>
            <View style={s.brandRow}>
              <View style={s.logo}>
                <Text style={s.logoText}>K</Text>
              </View>

              <View>
                <Text style={s.brand}>KRUSHIK AI</Text>
                <Text style={s.brandSub}>GROW WITH INTELLIGENCE</Text>
              </View>
            </View>

            <Pressable
              onPress={onComplete}
              style={s.skip}
              accessibilityRole="button"
            >
              <Text style={s.skipText}>Skip  →</Text>
            </Pressable>
          </View>

          <View style={s.main}>
            <View style={s.tag}>
              <View style={s.tagDot} />
              <Text style={s.tagText}>{slide.tag}</Text>
            </View>

            <Text style={s.title}>{slide.title}</Text>

            <Text style={s.description}>{slide.description}</Text>

            <View style={s.glassCard}>
              <View style={s.glassTop}>
                <View style={s.glassIcon}>
                  <Text style={s.glassIconText}>K</Text>
                </View>

                <View style={s.glassCopy}>
                  <Text style={s.glassLabel}>KRUSHIK AI</Text>
                  <Text style={s.glassTitle}>{slide.panelTitle}</Text>
                </View>

                <Text style={s.glassNumber}>0{index + 1}</Text>
              </View>

              <View style={s.glassDivider} />

              <Text style={s.glassDescription}>{slide.panelText}</Text>
            </View>
          </View>

          <View style={s.bottom}>
            <View style={s.progressRow}>
              <View style={s.dots}>
                {slides.map((item, i) => (
                  <Pressable
                    key={i}
                    onPress={() => setIndex(i)}
                    accessibilityRole="button"
                    accessibilityLabel={`Go to slide ${i + 1}`}
                    style={[s.dot, i === index && s.dotActive]}
                  />
                ))}
              </View>

              <Text style={s.counter}>0{index + 1} / 03</Text>
            </View>

            <View style={s.actions}>
              {index > 0 && (
                <Pressable
                  style={s.back}
                  onPress={previous}
                  accessibilityRole="button"
                >
                  <Text style={s.backText}>←</Text>
                </Pressable>
              )}

              <Pressable
                style={s.next}
                onPress={next}
                accessibilityRole="button"
              >
                <Text style={s.nextText}>
                  {index === 2 ? 'Get Started' : 'Continue'}
                </Text>
                <Text style={s.arrow}>↗</Text>
              </Pressable>
            </View>

            <Text style={s.footer}>
              BUILT FOR INDIA'S AGRICULTURAL COMMUNITY
            </Text>
          </View>
        </View>
      </SafeAreaView>
      </ImageBackground>
    </View>
  );
}

const s = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EDF2E9',
  },
  background: {
    flex: 1,
    width: '100%',
    backgroundColor: '#142A17',
  },
  backgroundImage: {
    resizeMode: 'cover',
  },
  shade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(8, 19, 11, 0.48)',
  },
  safe: {
    flex: 1,
    width: '100%',
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    paddingHorizontal: 23,
    paddingTop: 9,
    paddingBottom: 12,
    justifyContent: 'space-between',
  },
  header: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  logo: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#8DCC51',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.38)',
  },
  logoText: {
    color: '#142713',
    fontSize: 25,
    fontWeight: '900',
  },
  brand: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1.7,
  },
  brandSub: {
    color: '#E2E7D9',
    fontSize: 8,
    marginTop: 4,
    letterSpacing: 1.2,
    fontWeight: '700',
  },
  skip: {
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  skipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  main: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingBottom: 28,
  },
  tag: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    marginBottom: 20,
  },
  tagDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#9BD65F',
    marginRight: 9,
  },
  tagText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 43,
    lineHeight: 49,
    fontWeight: '900',
    letterSpacing: -1.5,
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  description: {
    maxWidth: 340,
    color: '#F4F1D9',
    fontSize: 14,
    lineHeight: 22,
    marginTop: 14,
    fontWeight: '500',
  },
  glassCard: {
    marginTop: 27,
    padding: 17,
    borderRadius: 22,
    backgroundColor: 'rgba(19, 31, 20, 0.63)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.29)',
  },
  glassTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  glassIcon: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: 'rgba(141,204,81,0.24)',
    borderWidth: 1,
    borderColor: 'rgba(155,214,95,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassIconText: {
    color: '#9BD65F',
    fontSize: 20,
    fontWeight: '900',
  },
  glassCopy: {
    flex: 1,
    marginLeft: 12,
  },
  glassLabel: {
    color: '#C8D69B',
    fontSize: 8,
    letterSpacing: 1.4,
    fontWeight: '800',
  },
  glassTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    marginTop: 5,
    letterSpacing: 0.4,
  },
  glassNumber: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 19,
    fontWeight: '900',
  },
  glassDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginVertical: 14,
  },
  glassDescription: {
    color: '#E2E7D9',
    fontSize: 11,
    lineHeight: 17,
  },
  bottom: {
    paddingBottom: 5,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.48)',
  },
  dotActive: {
    width: 27,
    backgroundColor: '#9BD65F',
  },
  counter: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  back: {
    width: 56,
    height: 54,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '700',
  },
  next: {
    flex: 1,
    height: 54,
    borderRadius: 40,
    backgroundColor: '#8DCC51',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextText: {
    color: '#142713',
    fontSize: 14,
    fontWeight: '900',
  },
  arrow: {
    color: '#142713',
    fontSize: 19,
    fontWeight: '900',
    marginLeft: 12,
  },
  footer: {
    color: 'rgba(255,255,255,0.76)',
    textAlign: 'center',
    fontSize: 8,
    letterSpacing: 1.15,
    fontWeight: '800',
    marginTop: 17,
  },
});

