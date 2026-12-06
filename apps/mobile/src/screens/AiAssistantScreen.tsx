
import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { designTokens } from '../theme/tokens';
import { sendAiAssistantMessage } from '../services/aiAssistantApi';

const C = designTokens.colors;
const S = designTokens.spacing;
const T = designTokens.typography.scale;
const R = designTokens.radii;

const HISTORY_KEY = 'krushik-ai-assistant-history-v1';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
};

const suggestions = [
  'How can I improve soil health?',
  'Explain crop rotation for Karnataka',
  'How do I manage pests naturally?',
];

export function AiAssistantScreen() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    AsyncStorage.getItem(HISTORY_KEY)
      .then((value) => {
        if (!active || !value) return;

        const parsed = JSON.parse(value);

        if (Array.isArray(parsed)) {
          setMessages(parsed);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const save = async (next: Message[]) => {
    setMessages(next);

    try {
      await AsyncStorage.setItem(
        HISTORY_KEY,
        JSON.stringify(next),
      );
    } catch {
      // Keep the conversation available in this session.
    }
  };

  const send = async (suggested?: string) => {
    const question = (suggested ?? draft).trim();

    if (!question || loading || !ready) return;

    const userMessage: Message = {
      id: `${Date.now()}-user`,
      role: 'user',
      text: question,
    };

    const conversation = [...messages, userMessage];

    const assistantId = `${Date.now()}-assistant`;

    setDraft('');
    await save(conversation);
    setLoading(true);

    let streamedText = '';

    try {
      const result = await sendAiAssistantMessage(
        question,
        (chunk) => {
          streamedText += chunk;

          setMessages([
            ...conversation,
            {
              id: assistantId,
              role: 'assistant',
              text: streamedText,
            },
          ]);
        },
      );

      const completedConversation = [
        ...conversation,
        {
          id: assistantId,
          role: 'assistant' as const,
          text: result.answer,
        },
      ];

      await save(completedConversation);
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Could not connect to the AI service. Please try again.';

      const finalText = streamedText
        ? `${streamedText}\n\nConnection interrupted: ${errorMessage}`
        : errorMessage;

      await save([
        ...conversation,
        {
          id: assistantId,
          role: 'assistant',
          text: finalText,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clear = async () => {
    if (loading) return;
    await save([]);
  };

  return (
    <View style={styles.container}>
      <View>
        <Text style={styles.eyebrow}>KRUSHIK INTELLIGENCE</Text>

        <Text style={styles.heading}>AI Assistant</Text>

        <Text style={styles.subtitle}>
          Agricultural guidance and verified market-record insights
        </Text>
      </View>

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>
          Important information
        </Text>

        <Text style={styles.noticeText}>
          This Assistant uses verified market records when matching data is available. Prices are source-reported observations, not guaranteed live quotes; the price unit may be unspecified. Market forecasts are experimental and not approved for production use. Weather records are not currently connected. General agricultural answers are AI-generated and should be checked with your local KVK or agriculture officials before important crop-specific decisions.
        </Text>
      </View>

      <View style={styles.chatHeader}>
        <Text style={styles.sectionTitle}>
          Your conversation
        </Text>

        <Pressable
          onPress={clear}
          disabled={loading || messages.length === 0}
        >
          <Text style={styles.clearText}>Clear chat</Text>
        </Pressable>
      </View>

      {!ready ? (
        <ActivityIndicator color={C.green} />
      ) : (
        <ScrollView
          style={styles.chat}
          contentContainerStyle={styles.chatContent}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          {messages.length === 0 ? (
            <View style={styles.welcome}>
              <Text style={styles.welcomeTitle}>
                How can I help your farm today?
              </Text>

              <Text style={styles.subtitle}>
                Ask about crops, cultivation, soil health or pest management.
              </Text>

              {suggestions.map((item) => (
                <Pressable
                  key={item}
                  style={styles.suggestion}
                  onPress={() => send(item)}
                  disabled={loading}
                >
                  <Text style={styles.suggestionText}>
                    {item}
                  </Text>

                  <Text style={styles.arrow}>›</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            messages.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.messageRow,
                  item.role === 'user'
                    ? styles.userRow
                    : styles.assistantRow,
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    item.role === 'user'
                      ? styles.userBubble
                      : styles.aiBubble,
                  ]}
                >
                  <Text
                    style={[
                      styles.messageRole,
                      item.role === 'user' && styles.userText,
                    ]}
                  >
                    {item.role === 'user' ? 'YOU' : 'KRUSHIK AI'}
                  </Text>

                  <Text
                    style={[
                      styles.messageText,
                      item.role === 'user' && styles.userText,
                    ]}
                  >
                    {item.text}
                  </Text>
                </View>
              </View>
            ))
          )}

          {loading && (
            <View style={styles.thinking}>
              <ActivityIndicator color={C.green} />

              <Text style={styles.subtitle}>
                {messages.length > 0 &&
                messages[messages.length - 1]?.role === 'assistant' &&
                messages[messages.length - 1]?.text
                  ? 'Generating response...'
                  : 'Connecting to KRUSHIK AI...'}
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      <View style={styles.composer}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask your farming question..."
          placeholderTextColor={C.muted}
          style={styles.input}
          multiline
          maxLength={2000}
          editable={!loading && ready}
        />

        <Pressable
          style={[
            styles.sendButton,
            (!draft.trim() || loading) && styles.disabled,
          ]}
          onPress={() => send()}
          disabled={!draft.trim() || loading || !ready}
          accessibilityRole="button"
        >
          {loading ? (
            <ActivityIndicator color={C.white} />
          ) : (
            <Text style={styles.sendText}>↑</Text>
          )}
        </Pressable>
      </View>

      <Text style={styles.footer}>
        AI responses can be inaccurate. Verify critical agricultural advice.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: S.md,
    paddingBottom: S.lg,
  },

  eyebrow: {
    color: C.green,
    fontSize: T.caption,
    fontWeight: '800',
    letterSpacing: 1,
  },

  heading: {
    color: C.text,
    fontSize: T.heading,
    fontWeight: '800',
    marginTop: S.xs,
  },

  subtitle: {
    color: C.muted,
    fontSize: T.body,
    lineHeight: 21,
    marginTop: S.xs,
  },

  notice: {
    backgroundColor: C.amberLight,
    borderRadius: R.medium,
    padding: S.md,
    gap: S.xs,
  },

  noticeTitle: {
    color: C.amber,
    fontSize: T.body,
    fontWeight: '800',
  },

  noticeText: {
    color: C.text,
    fontSize: T.caption,
    lineHeight: 19,
  },

  chatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  sectionTitle: {
    color: C.text,
    fontSize: T.headingSmall,
    fontWeight: '800',
  },

  clearText: {
    color: C.green,
    fontSize: T.caption,
    fontWeight: '800',
  },

  chat: {
    minHeight: 260,
    maxHeight: 470,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.large,
  },

  chatContent: {
    padding: S.md,
    gap: S.md,
    flexGrow: 1,
  },

  welcome: {
    flex: 1,
    justifyContent: 'center',
    gap: S.md,
    paddingVertical: S.md,
  },

  welcomeTitle: {
    color: C.text,
    fontSize: T.headingSmall,
    fontWeight: '800',
  },

  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: C.greenLight,
    borderRadius: R.medium,
    padding: S.md,
  },

  suggestionText: {
    color: C.green,
    fontSize: T.body,
    fontWeight: '600',
    flex: 1,
  },

  arrow: {
    color: C.green,
    fontSize: 23,
  },

  messageRow: {
    flexDirection: 'row',
    width: '100%',
  },

  userRow: {
    justifyContent: 'flex-end',
  },

  assistantRow: {
    justifyContent: 'flex-start',
  },

  bubble: {
    maxWidth: '91%',
    borderRadius: R.medium,
    padding: S.md,
    gap: S.xs,
  },

  userBubble: {
    backgroundColor: C.green,
  },

  aiBubble: {
    backgroundColor: C.greenLight,
  },

  messageRole: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900',
  },

  messageText: {
    color: C.text,
    fontSize: T.body,
    lineHeight: 22,
  },

  userText: {
    color: C.white,
  },

  thinking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: S.sm,
    padding: S.sm,
  },

  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: S.sm,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.large,
    padding: S.sm,
  },

  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    color: C.text,
    fontSize: T.body,
    padding: S.sm,
  },

  sendButton: {
    width: 44,
    height: 44,
    borderRadius: R.medium,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.green,
  },

  sendText: {
    color: C.white,
    fontSize: 25,
    fontWeight: '800',
  },

  disabled: {
    opacity: 0.45,
  },

  footer: {
    color: C.muted,
    fontSize: T.caption,
    textAlign: 'center',
  },
});
