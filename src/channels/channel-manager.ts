import type { AnyMessageContent, NewsletterMetadata, WAMediaUpload, WAMessage } from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';

export interface ChannelManager {
  create(name: string, description?: string): Promise<NewsletterMetadata>;
  metadata(type: 'invite' | 'jid', key: string): Promise<NewsletterMetadata | null>;
  follow(jid: string): Promise<unknown>;
  unfollow(jid: string): Promise<unknown>;
  mute(jid: string): Promise<unknown>;
  unmute(jid: string): Promise<unknown>;
  updateName(jid: string, name: string): Promise<unknown>;
  updateDescription(jid: string, description: string): Promise<unknown>;
  updatePicture(jid: string, image: WAMediaUpload): Promise<unknown>;
  removePicture(jid: string): Promise<unknown>;
  subscribersCount(jid: string): Promise<number>;
  adminCount(jid: string): Promise<number>;
  sendPost(jid: string, content: AnyMessageContent, subscriberOnly?: boolean): Promise<WAMessage | undefined>;
  react(jid: string, serverId: string, emoji?: string): Promise<void>;
  fetchMessages(jid: string, count?: number, since?: number, after?: number): Promise<unknown>;
  subscribeUpdates(jid: string): Promise<{ duration: string } | null>;
  delete(jid: string): Promise<void>;
}

export function createChannelManager(client: ArbClient): ChannelManager {
  return {
    create: (name, description) => client.socket.newsletterCreate(name, description),
    metadata: (type, key) => client.socket.newsletterMetadata(type, key),
    follow: (jid) => client.socket.newsletterFollow(jid),
    unfollow: (jid) => client.socket.newsletterUnfollow(jid),
    mute: (jid) => client.socket.newsletterMute(jid),
    unmute: (jid) => client.socket.newsletterUnmute(jid),
    updateName: (jid, name) => client.socket.newsletterUpdateName(jid, name),
    updateDescription: (jid, description) =>
      client.socket.newsletterUpdateDescription(jid, description),
    updatePicture: (jid, image) => client.socket.newsletterUpdatePicture(jid, image),
    removePicture: (jid) => client.socket.newsletterRemovePicture(jid),
    async subscribersCount(jid) {
      const res = await client.socket.newsletterSubscribers(jid);
      return res.subscribers;
    },
    adminCount: (jid) => client.socket.newsletterAdminCount(jid),
    sendPost: (jid, content, subscriberOnly) =>
      client.send(jid, content, subscriberOnly ? { newsletterSubscriberOnly: true } : undefined),
    react: (jid, serverId, emoji) => client.socket.newsletterReactMessage(jid, serverId, emoji),
    fetchMessages: (jid, count = 20, since = 0, after = 0) =>
      client.socket.newsletterFetchMessages(jid, count, since, after),
    subscribeUpdates: (jid) => client.socket.subscribeNewsletterUpdates(jid),
    delete: (jid) => client.socket.newsletterDelete(jid),
  };
}
