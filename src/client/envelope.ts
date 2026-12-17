import { randomBytes } from 'node:crypto';
import { getBizNodeForMessage } from '../baileys.js';
import type { BinaryNode, proto } from '../baileys.js';
import { unwrapMessage } from './message.js';

const ORDER_FLOW_NAMES: Record<string, string> = {
  review_and_pay: 'order_details',
  review_order: 'order_status',
  payment_info: 'payment_info',
  payment_status: 'payment_status',
  payment_method: 'payment_method',
};

export function interactiveNodes(message: proto.IMessage): BinaryNode[] {
  const content = unwrapMessage(message);
  if (content.botForwardedMessage || content.richResponseMessage) {
    return [{ tag: 'biz', attrs: {} }];
  }

  const nativeFlow = content.interactiveMessage?.nativeFlowMessage;
  const firstButton = nativeFlow?.buttons?.[0]?.name;
  const orderFlow = firstButton ? ORDER_FLOW_NAMES[firstButton] : undefined;
  if (orderFlow) {
    return [{ tag: 'biz', attrs: { native_flow_name: orderFlow }, content: [] }];
  }

  const bizNode = getBizNodeForMessage(content);
  return bizNode ? [bizNode] : [];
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
