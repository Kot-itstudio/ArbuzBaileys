import { describe, expect, it } from 'vitest';
import { DisconnectReason, makeWASocket, proto, useMultiFileAuthState } from '../src/index.js';

describe('public re-exports', () => {
  it('exposes the upstream core', () => {
    expect(typeof makeWASocket).toBe('function');
    expect(typeof useMultiFileAuthState).toBe('function');
    expect(DisconnectReason.loggedOut).toBe(401);
    expect(DisconnectReason.restartRequired).toBe(515);
    expect(typeof proto.Message.fromObject).toBe('function');
    expect(typeof proto.Message.encode).toBe('function');
    expect(typeof proto.Message.decode).toBe('function');
  });
});
