import { randomBytes } from 'node:crypto';
import type { BinaryNode, proto } from '../baileys.js';
import { unwrapMessage } from './message.js';

const ORDER_FLOW_NAMES: Record<string, string> = {
  review_and_pay: 'order_details',
  review_order: 'order_status',
  payment_info: 'payment_info',
  payment_status: 'payment_status',
  payment_method: 'payment_method',
};

const PRIVACY_MODE_OFFSET = 77_980_457;

export function interactiveNodes(message: proto.IMessage): BinaryNode[] {
  const content = unwrapMessage(message);
  const nativeFlow = content.interactiveMessage?.nativeFlowMessage;
  const firstButton = nativeFlow?.buttons?.[0]?.name;
  const hasInteractive = Boolean(
    content.interactiveMessage || content.buttonsMessage || content.listMessage,
  );

  if (!hasInteractive) {
    if (content.botForwardedMessage || content.richResponseMessage) {
      return [{ tag: 'biz', attrs: {} }];
    }
    return [];
  }

  const orderFlow = firstButton ? ORDER_FLOW_NAMES[firstButton] : undefined;
  if (orderFlow) {
    return [{ tag: 'biz', attrs: { native_flow_name: orderFlow }, content: [] }];
  }

  const privacyModeTs = Math.floor(Date.now() / 1000) - PRIVACY_MODE_OFFSET;
  return [
    {
      tag: 'biz',
      attrs: {
        actual_actors: '2',
        host_storage: '2',
        privacy_mode_ts: `${privacyModeTs}`,
      },
      content: [
        {
          tag: 'engagement',
          attrs: { customer_service_state: 'open', conversation_state: 'open' },
        },
        {
          tag: 'interactive',
          attrs: { type: 'native_flow', v: '1' },
          content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' }, content: [] }],
        },
      ],
    },
  ];
}

export function wrapInteractive(message: proto.IMessage): proto.IMessage {
  if (
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message ||
    message.documentWithCaptionMessage?.message
  ) {
    return message;
  }
  if (!(message.interactiveMessage || message.buttonsMessage || message.listMessage)) {
    return message;
  }
  return {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
          messageSecret: randomBytes(32),
        },
        ...message,
      },
    },
  };
}
