import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { designTokens } from '../theme/tokens';

export type AuthMode = 'login' | 'register' | 'forgot';

type Props = {
  initialMode?: AuthMode;
  onBack: () => void;
};

const C = designTokens.colors;

const ROLES = ['Farmer', 'Trader / Buyer', 'FPO'] as const;
type UserRole = (typeof ROLES)[number];

export function AuthScreen({ initialMode = 'login', onBack }: Props) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [location, setLocation] = useState('');
  const [role, setRole] = useState<UserRole>('Farmer');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = () => {
    setError(null);
    setNotice(null);

    const cleanId = identifier.trim();

    if (mode === 'login') {
      if (!cleanId) {
        setError('Enter your mobile number or email address.');
        return;
      }
      if (password.length < 6) {
        setError('Enter a password of at least 6 characters.');
        return;
      }
      setNotice(
        'Authentication service is not connected yet. Your inputs were validated locally — continue as guest to browse verified market data.',
      );
      return;
    }

    if (mode === 'register') {
      if (!fullName.trim()) {
        setError('Enter your full name to create an account.');
        return;
      }
      if (!cleanId) {
        setError('Enter a valid mobile number or email address.');
        return;
      }
      if (password.length < 6) {
        setError('Choose a password with at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match. Check both fields and try again.');
        return;
      }
      setNotice(
        `Registration preview validated for ${role}. Account creation will activate once the authentication backend is connected.`,
      );
      return;
    }

    // forgot password
    if (!cleanId) {
      setError('Enter the mobile number or email linked to your account.');
      return;
    }
    setNotice(
      'Password recovery is not connected to a backend service yet. No reset message was sent.',
    );
  };

  const title =
    mode === 'login'
      ? 'Welcome back'
      : mode === 'register'
        ? 'Create your account'
        : 'Reset password';

  const subtitle =
    mode === 'login'
      ? 'Sign in to sync your watchlist, alerts, and farm records across devices.'
      : mode === 'register'
        ? 'Join KRUSHIK AI for verified mandi prices, trends, and farm insights.'
        : 'Enter your registered mobile number or email to request a password reset.';

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <View style={styles.heroTopRow}>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back to profile"
            style={styles.backChip}
          >
            <Feather name="arrow-left" size={14} color={C.white} />
            <Text style={styles.backChipText}>Back</Text>
          </Pressable>
          <Text style={styles.heroTag}>KRUSHIK AI · ACCOUNT</Text>
        </View>

        <Text style={styles.heroTitle}>{title}</Text>
        <Text style={styles.heroSubtitle}>{subtitle}</Text>

        <View style={styles.modeSwitch}>
          {(
            [
              { key: 'login', label: 'Sign In' },
              { key: 'register', label: 'Register' },
              { key: 'forgot', label: 'Forgot' },
            ] as { key: AuthMode; label: string }[]
          ).map((tab) => {
            const active = mode === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => switchMode(tab.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.modeTab, active && styles.modeTabActive]}
              >
                <Text
                  style={[
                    styles.modeTabText,
                    active && styles.modeTabTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        {mode === 'register' ? (
          <>
            <Text style={styles.label}>FULL NAME</Text>
            <View style={styles.inputWrap}>
              <Feather name="user" size={16} color={C.muted} />
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="e.g. Ramesh Gowda"
                placeholderTextColor={C.placeholderMuted}
                style={styles.input}
                autoCapitalize="words"
              />
            </View>

            <Text style={styles.label}>ACCOUNT ROLE</Text>
            <View style={styles.roleRow}>
              {ROLES.map((item) => {
                const selected = role === item;
                return (
                  <Pressable
                    key={item}
                    onPress={() => setRole(item)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.roleChip, selected && styles.roleChipActive]}
                  >
                    <Text
                      style={[
                        styles.roleChipText,
                        selected && styles.roleChipTextActive,
                      ]}
                    >
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        <Text style={styles.label}>MOBILE NUMBER OR EMAIL</Text>
        <View style={styles.inputWrap}>
          <Feather name="mail" size={16} color={C.muted} />
          <TextInput
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="e.g. +91 98765 43210 or name@example.com"
            placeholderTextColor={C.placeholderMuted}
            style={styles.input}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>

        {mode === 'register' ? (
          <>
            <Text style={styles.label}>DISTRICT / TALUK (OPTIONAL)</Text>
            <View style={styles.inputWrap}>
              <Feather name="map-pin" size={16} color={C.muted} />
              <TextInput
                value={location}
                onChangeText={setLocation}
                placeholder="e.g. Shivamogga, Thirthahalli"
                placeholderTextColor={C.placeholderMuted}
                style={styles.input}
              />
            </View>
          </>
        ) : null}

        {mode !== 'forgot' ? (
          <>
            <Text style={styles.label}>PASSWORD</Text>
            <View style={styles.inputWrap}>
              <Feather name="lock" size={16} color={C.muted} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password (min. 6 characters)"
                placeholderTextColor={C.placeholderMuted}
                style={styles.input}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
              <Pressable
                onPress={() => setShowPassword((value) => !value)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                hitSlop={8}
              >
                <Feather
                  name={showPassword ? 'eye-off' : 'eye'}
                  size={16}
                  color={C.muted}
                />
              </Pressable>
            </View>
          </>
        ) : null}

        {mode === 'register' ? (
          <>
            <Text style={styles.label}>CONFIRM PASSWORD</Text>
            <View style={styles.inputWrap}>
              <Feather name="shield" size={16} color={C.muted} />
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Re-enter password"
                placeholderTextColor={C.placeholderMuted}
                style={styles.input}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
            </View>
          </>
        ) : null}

        {mode === 'login' ? (
          <Pressable
            onPress={() => switchMode('forgot')}
            accessibilityRole="button"
            style={styles.forgotLink}
          >
            <Text style={styles.forgotLinkText}>Forgot password?</Text>
          </Pressable>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <Feather name="alert-circle" size={15} color={C.red} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {notice ? (
          <View style={styles.noticeBox}>
            <Feather name="info" size={15} color={C.accentText} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={handleSubmit}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.primaryButtonText}>
            {mode === 'login'
              ? 'Sign In'
              : mode === 'register'
                ? 'Create Account'
                : 'Send Reset Instructions'}
          </Text>
          <Feather name="arrow-right" size={17} color={C.accentText} />
        </Pressable>

        <View style={styles.footerRow}>
          {mode === 'login' ? (
            <>
              <Text style={styles.footerLabel}>New to KRUSHIK AI?</Text>
              <Pressable onPress={() => switchMode('register')}>
                <Text style={styles.footerAction}>Create an account</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.footerLabel}>Already have an account?</Text>
              <Pressable onPress={() => switchMode('login')}>
                <Text style={styles.footerAction}>Sign in</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>

      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        style={styles.guestButton}
      >
        <Text style={styles.guestButtonText}>Continue without signing in</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 14,
    paddingBottom: 16,
  },
  hero: {
    backgroundColor: C.forestDeep,
    borderRadius: 22,
    padding: 18,
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 6,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  backChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  backChipText: {
    color: C.white,
    fontSize: 11,
    fontWeight: '700',
  },
  heroTag: {
    color: C.accent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  heroTitle: {
    color: C.white,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  heroSubtitle: {
    color: C.greenTextLight,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 14,
    padding: 4,
    marginTop: 16,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabActive: {
    backgroundColor: C.accent,
  },
  modeTabText: {
    color: C.greenTextLight,
    fontSize: 11,
    fontWeight: '800',
  },
  modeTabTextActive: {
    color: C.accentText,
    fontWeight: '900',
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    shadowColor: C.forestShadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  label: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginTop: 10,
    marginBottom: 6,
  },
  inputWrap: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    minWidth: 0,
    color: C.text,
    fontSize: 13,
    paddingVertical: 10,
  },
  roleRow: {
    flexDirection: 'row',
    gap: 6,
  },
  roleChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  roleChipActive: {
    backgroundColor: C.accentLight,
    borderColor: C.accentStrong,
  },
  roleChipText: {
    color: C.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  roleChipTextActive: {
    color: C.accentText,
    fontWeight: '900',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: 10,
    paddingVertical: 4,
  },
  forgotLinkText: {
    color: C.green,
    fontSize: 11,
    fontWeight: '800',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    padding: 11,
    borderRadius: 12,
    backgroundColor: C.redPale,
    borderWidth: 1,
    borderColor: C.redBorder,
  },
  errorText: {
    flex: 1,
    color: C.red,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    padding: 11,
    borderRadius: 12,
    backgroundColor: C.accentLight,
    borderWidth: 1,
    borderColor: C.border,
  },
  noticeText: {
    flex: 1,
    color: C.accentText,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
  },
  primaryButton: {
    minHeight: 50,
    marginTop: 16,
    borderRadius: 14,
    backgroundColor: C.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: C.accentText,
    fontSize: 14,
    fontWeight: '900',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  footerLabel: {
    color: C.muted,
    fontSize: 11,
  },
  footerAction: {
    color: C.green,
    fontSize: 11,
    fontWeight: '900',
  },
  guestButton: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestButtonText: {
    color: C.mutedStrong,
    fontSize: 12,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.85,
  },
});
