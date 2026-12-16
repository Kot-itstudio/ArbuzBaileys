import type { AnyMediaMessageContent, AnyMessageContent, WAMessageKey } from '../baileys.js';

export const EPHEMERAL = {
  OFF: 0,
  HOURS_24: 86_400,
  DAYS_7: 604_800,
  DAYS_90: 7_776_000,
} as const;

const MAX_POLL_OPTIONS = 12;

export function buildReaction(emoji: string, key: WAMessageKey): AnyMessageContent {
  return { react: { text: emoji, key } };
}

export function buildPoll(name: string, values: string[], selectableCount = 1): AnyMessageContent {
  if (values.length === 0) throw new Error('poll requires at least one option');
  if (values.length > MAX_POLL_OPTIONS) {
    throw new Error(`poll supports at most ${MAX_POLL_OPTIONS} options`);
  }
  const clamped = Math.min(Math.max(selectableCount, 0), values.length);
  return { poll: { name, values, selectableCount: clamped } };
}

export function buildDisappearingInChat(value: number | boolean): AnyMessageContent {
  return { disappearingMessagesInChat: value };
}

export function buildViewOnce(
  content: AnyMediaMessageContent,
): AnyMediaMessageContent & { viewOnce: boolean } {
  return { ...content, viewOnce: true };
}
