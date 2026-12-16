import type { proto } from '../baileys.js';

const WRAPPERS = [
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'ephemeralMessage',
  'editedMessage',
] as const;

export function unwrapMessage(message: proto.IMessage): proto.IMessage {
  let current = message;
  for (let depth = 0; depth < 5; depth += 1) {
    let next: proto.IMessage | null | undefined;
    for (const wrapper of WRAPPERS) {
      const value = current[wrapper] as { message?: proto.IMessage | null } | null | undefined;
      if (value?.message) {
        next = value.message;
        break;
      }
    }
    if (!next) break;
    current = next;
  }
  return current;
}

export function isViewOnceMessage(message: proto.IMessage): boolean {
  return Boolean(
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message ||
    message.viewOnceMessageV2Extension?.message,
  );
}
