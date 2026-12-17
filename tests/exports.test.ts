import { describe, expect, it } from 'vitest';
import * as root from '../src/index.js';
import * as botPkg from '../src/bot/index.js';
import * as businessPkg from '../src/business/index.js';
import * as callsPkg from '../src/calls/index.js';
import * as channelsPkg from '../src/channels/index.js';
import * as groupsPkg from '../src/groups/index.js';
import * as messagesPkg from '../src/messages/index.js';
import * as stickersPkg from '../src/stickers/index.js';
import * as storesPkg from '../src/store/index.js';

describe('public and modular subpath exports', () => {
  it('exposes Baileys v7.2.3 core and ArbuzBaileys layers from root', () => {
    expect(typeof root.makeWASocket).toBe('function');
    expect(typeof root.useMultiFileAuthState).toBe('function');
    expect(typeof root.useSqliteAuthState).toBe('function');
    expect(typeof root.migrateAuthState).toBe('function');
    expect(root.DisconnectReason.loggedOut).toBe(401);
    expect(root.DisconnectReason.restartRequired).toBe(515);
    expect(typeof root.proto.Message.fromObject).toBe('function');
    expect(typeof root.proto.Message.encode).toBe('function');
    expect(typeof root.proto.Message.decode).toBe('function');
    expect(typeof root.createClient).toBe('function');
    expect(typeof root.createBot).toBe('function');
    expect(typeof root.Sticker).toBe('function');
  });

  it('exposes modular subpath entrypoints', () => {
    expect(typeof stickersPkg.Sticker).toBe('function');
    expect(typeof stickersPkg.Sticker.fromMessage).toBe('function');
    expect(typeof stickersPkg.buildStickerMaskPgm).toBe('function');
    expect(typeof stickersPkg.injectStickerExif).toBe('function');
    expect(typeof botPkg.createBot).toBe('function');
    expect(typeof botPkg.createRouter).toBe('function');
    expect(typeof botPkg.rateLimit).toBe('function');
    expect(typeof botPkg.createSqliteSessionStore).toBe('function');
    expect(typeof storesPkg.createSqliteMessageStore).toBe('function');
    expect(typeof storesPkg.createSqliteSessionStore).toBe('function');
    expect(typeof storesPkg.createSqliteStores).toBe('function');
    expect(typeof groupsPkg.createGroupManager).toBe('function');
    expect(typeof channelsPkg.createChannelManager).toBe('function');
    expect(typeof businessPkg.createBusinessManager).toBe('function');
    expect(typeof callsPkg.createVoipManager).toBe('function');
    expect(typeof messagesPkg.buildText).toBe('function');
    expect(typeof messagesPkg.getPollCreationInfo).toBe('function');
  });
});
