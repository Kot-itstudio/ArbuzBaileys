import { getAggregateVotesInPollMessage, wrapGroupStatusMessage } from '../baileys.js';
import type {
  AnyMediaMessageContent,
  AnyMessageContent,
  EventMessageOptions,
  proto,
  WALocationMessage,
  WAMessage,
  WAMessageKey,
} from '../baileys.js';

export const EPHEMERAL = {
  OFF: 0,
  HOURS_24: 86_400,
  DAYS_7: 604_800,
  DAYS_90: 7_776_000,
} as const;

const MAX_POLL_OPTIONS = 12;

export interface ContactCardInput {
  fullName: string;
  phone: string;
  organization?: string;
  email?: string;
  url?: string;
}

export interface LocationOptions {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
  url?: string;
  isLive?: boolean;
  accuracyInMeters?: number;
}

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

export function getPollVotes(
  pollMessage: WAMessage,
  meId?: string,
): { name: string; voters: string[] }[] {
  return getAggregateVotesInPollMessage({
    message: pollMessage.message,
    pollUpdates: pollMessage.pollUpdates,
  }, meId);
}

export function buildDisappearingInChat(value: number | boolean): AnyMessageContent {
  return { disappearingMessagesInChat: value };
}

export function buildLimitSharing(enabled: boolean): AnyMessageContent {
  return { limitSharing: enabled };
}

export function buildViewOnce(
  content: AnyMediaMessageContent,
): AnyMediaMessageContent & { viewOnce: boolean } {
  return { ...content, viewOnce: true };
}

export function buildLocation(opts: LocationOptions): AnyMessageContent {
  if (!Number.isFinite(opts.latitude) || opts.latitude < -90 || opts.latitude > 90) {
    throw new Error('latitude must be between -90 and 90');
  }
  if (!Number.isFinite(opts.longitude) || opts.longitude < -180 || opts.longitude > 180) {
    throw new Error('longitude must be between -180 and 180');
  }
  const location: WALocationMessage = {
    degreesLatitude: opts.latitude,
    degreesLongitude: opts.longitude,
    name: opts.name,
    address: opts.address,
    url: opts.url,
    isLive: opts.isLive,
    accuracyInMeters: opts.accuracyInMeters,
  };
  return { location };
}

export function formatVCard(input: ContactCardInput): string {
  const digits = input.phone.replace(/\D/g, '');
  if (!digits) throw new Error('contact phone must contain digits');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${input.fullName}`,
    ...(input.organization ? [`ORG:${input.organization};`] : []),
    `TEL;type=CELL;type=VOICE;waid=${digits}:+${digits}`,
    ...(input.email ? [`EMAIL:${input.email}`] : []),
    ...(input.url ? [`URL:${input.url}`] : []),
    'END:VCARD',
  ];
  return lines.join('\n');
}

export function buildContact(input: ContactCardInput): AnyMessageContent {
  return {
    contacts: {
      displayName: input.fullName,
      contacts: [{ displayName: input.fullName, vcard: formatVCard(input) }],
    },
  };
}

export function buildContacts(
  inputs: readonly ContactCardInput[],
  displayName?: string,
): AnyMessageContent {
  if (inputs.length === 0) throw new Error('contacts requires at least one contact');
  const contacts: proto.Message.IContactMessage[] = inputs.map((item) => ({
    displayName: item.fullName,
    vcard: formatVCard(item),
  }));
  return {
    contacts: {
      displayName: displayName ?? inputs[0]!.fullName,
      contacts,
    },
  };
}

export function buildEvent(options: EventMessageOptions): AnyMessageContent {
  return { event: options };
}

export function buildGroupStatus(content: proto.IMessage): proto.IMessage {
  return wrapGroupStatusMessage(content);
}
