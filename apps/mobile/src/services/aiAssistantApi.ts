
const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  'http://127.0.0.1:3001/api/v1'
).replace(/\/+$/, '');

type StreamRecord = {
  type?: string;
  token?: string;
  message?: string;
};

export async function sendAiAssistantMessage(
  message: string,
  onChunk?: (chunk: string) => void,
) {
  const response = await fetch(
    `${API_BASE_URL}/ai-assistant/chat/stream`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/x-ndjson',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message,
        language: 'auto',
      }),
    },
  );

  if (!response.ok) {
    let payload: any;

    try {
      payload = await response.json();
    } catch {
      // Use the HTTP status if the server response is not JSON.
    }

    throw new Error(
      typeof payload?.message === 'string'
        ? payload.message
        : `AI service error (HTTP ${response.status}).`,
    );
  }

  if (!response.body) {
    throw new Error(
      'Streaming is not supported by this connection.',
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let buffer = '';
  let answer = '';
  let completed = false;

  const processLine = (line: string) => {
    const trimmed = line.trim();

    if (!trimmed) {
      return;
    }

    let record: StreamRecord;

    try {
      record = JSON.parse(trimmed) as StreamRecord;
    } catch {
      throw new Error('The AI service returned invalid streaming data.');
    }

    if (record.type === 'token' && typeof record.token === 'string') {
      answer += record.token;
      onChunk?.(record.token);
    }

    if (record.type === 'error') {
      throw new Error(
        record.message || 'AI response failed. Please try again.',
      );
    }

    if (record.type === 'done') {
      completed = true;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        processLine(line);
      }
    }

    buffer += decoder.decode();

    if (buffer.trim()) {
      processLine(buffer);
    }

    if (!completed) {
      throw new Error(
        'The AI connection ended before the response was completed.',
      );
    }

    if (!answer.trim()) {
      throw new Error('The AI service returned an empty response.');
    }

    return {
      answer: answer.trim(),
      provider: 'ollama',
    };
  } finally {
    reader.releaseLock();
  }
}
