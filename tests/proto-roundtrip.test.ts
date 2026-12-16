import { describe, expect, it } from 'vitest';
import { proto } from '../src/index.js';

function roundTrip(payload: proto.IMessage): Record<string, unknown> {
  const message = proto.Message.fromObject(payload);
  const decoded = proto.Message.decode(proto.Message.encode(message).finish());
  return decoded.toJSON() as Record<string, unknown>;
}

describe('WAProto round-trip (real baileys v7)', () => {
  it('does not ship verify() - guard against assuming it exists', () => {
    const maybeVerify = (proto.Message as unknown as Record<string, unknown>)['verify'];
    expect(maybeVerify).toBeUndefined();
  });

  it('preserves a text message', () => {
    const back = roundTrip({ conversation: 'hello' });
    expect(back['conversation']).toBe('hello');
  });

  it('preserves interactiveMessage.nativeFlowMessage', () => {
    const back = roundTrip({
      interactiveMessage: {
        body: { text: 'pick' },
        nativeFlowMessage: {
          buttons: [
            {
              name: 'quick_reply',
              buttonParamsJson: JSON.stringify({ display_text: 'Yes', id: 'yes' }),
            },
          ],
          messageVersion: 1,
        },
      },
    });
    const interactive = back['interactiveMessage'] as {
      nativeFlowMessage?: { buttons?: { name?: string }[] };
    };
    expect(interactive.nativeFlowMessage?.buttons?.[0]?.name).toBe('quick_reply');
  });

  it('silently drops fabricated fields (why round-trip comparison is mandatory)', () => {
    const fabricated = { conversation: 'x', url_buttons: [{ title: 't', url: 'u' }] };
    const back = roundTrip(fabricated as proto.IMessage);
    expect(back['url_buttons']).toBeUndefined();
    expect(back['conversation']).toBe('x');
  });
});
