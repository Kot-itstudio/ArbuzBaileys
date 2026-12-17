import type { BaileysEventMap } from '../baileys.js';

export const FORWARDED_EVENTS = [
  'connection.update',
  'creds.update',
  'messaging-history.set',
  'messaging-history.status',
  'chats.upsert',
  'chats.update',
  'lid-mapping.update',
  'chats.delete',
  'presence.update',
  'contacts.upsert',
  'contacts.update',
  'messages.delete',
  'messages.update',
  'messages.media-update',
  'messages.upsert',
  'messages.reaction',
  'message-receipt.update',
  'groups.upsert',
  'groups.update',
  'group-participants.update',
  'group.join-request',
  'group.member-tag.update',
  'blocklist.set',
  'blocklist.update',
  'call',
  'labels.edit',
  'labels.association',
  'newsletter.reaction',
  'newsletter.view',
  'newsletter-participants.update',
  'newsletter-settings.update',
  'message-capping.update',
  'chats.lock',
  'settings.update',
  'agent.update',
  'chat-assignment.update',
] as const satisfies readonly (keyof BaileysEventMap)[];

type UnforwardedEvents = Exclude<keyof BaileysEventMap, (typeof FORWARDED_EVENTS)[number]>;
const allEventsForwarded: [UnforwardedEvents] extends [never] ? true : UnforwardedEvents = true;
void allEventsForwarded;
