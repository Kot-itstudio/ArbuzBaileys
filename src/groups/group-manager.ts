import { jidNormalizedUser } from '../baileys.js';
import type {
  AnyMessageContent,
  GroupMetadata,
  GroupParticipant,
  ParticipantAction,
  WAMediaUpload,
  WAMessage,
} from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';
import { isSameUser } from '../client/jid.js';

export interface GroupManagerOptions {
  cacheTtlMs?: number;
}

export interface GroupManager {
  metadata(jid: string, forceRefresh?: boolean): Promise<GroupMetadata>;
  invalidate(jid: string): void;
  listJoined(): Promise<Record<string, GroupMetadata>>;
  create(subject: string, participants: string[]): Promise<GroupMetadata>;
  leave(jid: string): Promise<void>;
  inviteCode(jid: string): Promise<string | undefined>;
  inviteLink(jid: string): Promise<string | undefined>;
  revokeInvite(jid: string): Promise<string | undefined>;
  joinByLink(linkOrCode: string): Promise<string | undefined>;
  getInviteInfo(linkOrCode: string): Promise<GroupMetadata>;
  add(jid: string, participants: string[]): ReturnType<ArbClient['socket']['groupParticipantsUpdate']>;
  remove(jid: string, participants: string[]): ReturnType<ArbClient['socket']['groupParticipantsUpdate']>;
  promote(jid: string, participants: string[]): ReturnType<ArbClient['socket']['groupParticipantsUpdate']>;
  demote(jid: string, participants: string[]): ReturnType<ArbClient['socket']['groupParticipantsUpdate']>;
  setSubject(jid: string, subject: string): Promise<void>;
  setDescription(jid: string, description?: string): Promise<void>;
  setPicture(jid: string, image: WAMediaUpload): Promise<void>;
  setAnnouncement(jid: string, enabled: boolean): Promise<void>;
  setLocked(jid: string, enabled: boolean): Promise<void>;
  setMemberAddMode(jid: string, mode: 'admin_add' | 'all_member_add'): Promise<void>;
  setHistoryShareMode(jid: string, mode: 'admin_share' | 'all_member_share'): Promise<void>;
  setJoinApproval(jid: string, enabled: boolean): Promise<void>;
  setDisappearing(jid: string, seconds: number): Promise<void>;
  pendingRequests(jid: string): ReturnType<ArbClient['socket']['groupRequestParticipantsList']>;
  approveRequests(jid: string, participants: string[]): ReturnType<ArbClient['socket']['groupRequestParticipantsUpdate']>;
  rejectRequests(jid: string, participants: string[]): ReturnType<ArbClient['socket']['groupRequestParticipantsUpdate']>;
  participants(jid: string): Promise<GroupParticipant[]>;
  isAdmin(jid: string, userJid: string): Promise<boolean>;
  isBotAdmin(jid: string): Promise<boolean>;
  mentionAll(
    jid: string,
    text: string,
    opts?: { excludeSelf?: boolean; excludeAdmins?: boolean; quoted?: WAMessage },
  ): Promise<WAMessage | undefined>;
  postStatus(jid: string, content: AnyMessageContent): Promise<WAMessage | undefined>;
  dispose(): void;
}

export function extractInviteCode(linkOrCode: string): string {
  const trimmed = linkOrCode.trim();
  const match = trimmed.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
  if (match?.[1]) return match[1];
  return trimmed.split(/[?#]/)[0] ?? trimmed;
}

function normalizeParticipantJids(jids: readonly string[]): string[] {
  return jids.map((item) => {
    if (item.includes('@')) return jidNormalizedUser(item);
    const digits = item.replace(/\D/g, '');
    return digits ? `${digits}@s.whatsapp.net` : item;
  });
}

export function createGroupManager(
  client: ArbClient,
  options: GroupManagerOptions = {},
): GroupManager {
  const cacheTtlMs = options.cacheTtlMs ?? 60_000;
  const cache = new Map<string, { data: GroupMetadata; expiresAt: number }>();

  const offParticipants = client.on('group-participants.update', ({ id }) => {
    cache.delete(id);
  });
  const offUpdate = client.on('groups.update', (updates) => {
    for (const u of updates) {
      if (u.id) cache.delete(u.id);
    }
  });

  async function metadata(jid: string, forceRefresh = false): Promise<GroupMetadata> {
    const now = Date.now();
    const cached = cache.get(jid);
    if (!forceRefresh && cached && cached.expiresAt > now) {
      return cached.data;
    }
    const data = await client.socket.groupMetadata(jid);
    cache.set(jid, { data, expiresAt: now + cacheTtlMs });
    return data;
  }

  function updateParticipants(jid: string, participants: string[], action: ParticipantAction) {
    cache.delete(jid);
    return client.socket.groupParticipantsUpdate(jid, normalizeParticipantJids(participants), action);
  }

  function participantMatches(p: GroupParticipant, userJid: string): boolean {
    return (
      isSameUser(p.id, userJid) ||
      isSameUser(p.phoneNumber, userJid) ||
      isSameUser(p.lid, userJid)
    );
  }

  return {
    metadata,
    invalidate(jid) {
      cache.delete(jid);
    },
    listJoined() {
      return client.socket.groupFetchAllParticipating();
    },
    create(subject, participants) {
      return client.socket.groupCreate(subject, normalizeParticipantJids(participants));
    },
    leave(jid) {
      cache.delete(jid);
      return client.socket.groupLeave(jid);
    },
    inviteCode(jid) {
      return client.socket.groupInviteCode(jid);
    },
    async inviteLink(jid) {
      const code = await client.socket.groupInviteCode(jid);
      return code ? `https://chat.whatsapp.com/${code}` : undefined;
    },
    revokeInvite(jid) {
      return client.socket.groupRevokeInvite(jid);
    },
    joinByLink(linkOrCode) {
      return client.socket.groupAcceptInvite(extractInviteCode(linkOrCode));
    },
    getInviteInfo(linkOrCode) {
      return client.socket.groupGetInviteInfo(extractInviteCode(linkOrCode));
    },
    add: (jid, participants) => updateParticipants(jid, participants, 'add'),
    remove: (jid, participants) => updateParticipants(jid, participants, 'remove'),
    promote: (jid, participants) => updateParticipants(jid, participants, 'promote'),
    demote: (jid, participants) => updateParticipants(jid, participants, 'demote'),
    setSubject(jid, subject) {
      cache.delete(jid);
      return client.socket.groupUpdateSubject(jid, subject);
    },
    setDescription(jid, description) {
      cache.delete(jid);
      return client.socket.groupUpdateDescription(jid, description);
    },
    setPicture(jid, image) {
      return client.socket.updateProfilePicture(jid, image);
    },
    setAnnouncement(jid, enabled) {
      cache.delete(jid);
      return client.socket.groupSettingUpdate(jid, enabled ? 'announcement' : 'not_announcement');
    },
    setLocked(jid, enabled) {
      cache.delete(jid);
      return client.socket.groupSettingUpdate(jid, enabled ? 'locked' : 'unlocked');
    },
    setMemberAddMode(jid, mode) {
      cache.delete(jid);
      return client.socket.groupMemberAddMode(jid, mode);
    },
    setHistoryShareMode(jid, mode) {
      cache.delete(jid);
      return client.socket.groupMemberShareHistoryMode(jid, mode);
    },
    setJoinApproval(jid, enabled) {
      cache.delete(jid);
      return client.socket.groupJoinApprovalMode(jid, enabled ? 'on' : 'off');
    },
    setDisappearing(jid, seconds) {
      return client.socket.groupToggleEphemeral(jid, seconds);
    },
    pendingRequests(jid) {
      return client.socket.groupRequestParticipantsList(jid);
    },
    approveRequests(jid, participants) {
      return client.socket.groupRequestParticipantsUpdate(
        jid,
        normalizeParticipantJids(participants),
        'approve',
      );
    },
    rejectRequests(jid, participants) {
      return client.socket.groupRequestParticipantsUpdate(
        jid,
        normalizeParticipantJids(participants),
        'reject',
      );
    },
    async participants(jid) {
      return (await metadata(jid)).participants;
    },
    async isAdmin(jid, userJid) {
      const meta = await metadata(jid);
      const found = meta.participants.find((p) => participantMatches(p, userJid));
      return found?.admin === 'admin' || found?.admin === 'superadmin';
    },
    async isBotAdmin(jid) {
      const me = client.socket.user?.id;
      const lid = client.socket.user?.lid;
      const meta = await metadata(jid);
      const found = meta.participants.find(
        (p) => (me && participantMatches(p, me)) || (lid && participantMatches(p, lid)),
      );
      return found?.admin === 'admin' || found?.admin === 'superadmin';
    },
    async mentionAll(jid, text, opts = {}) {
      const meta = await metadata(jid);
      const me = client.socket.user?.id;
      const lid = client.socket.user?.lid;
      const mentions = meta.participants
        .filter((p) => {
          if (opts.excludeSelf && ((me && participantMatches(p, me)) || (lid && participantMatches(p, lid)))) {
            return false;
          }
          if (opts.excludeAdmins && (p.admin === 'admin' || p.admin === 'superadmin')) {
            return false;
          }
          return true;
        })
        .map((p) => p.id);
      return client.send(jid, { text, mentions }, opts.quoted ? { quoted: opts.quoted } : undefined);
    },
    postStatus(jid, content) {
      return client.send(jid, content, { groupStatus: true });
    },
    dispose() {
      offParticipants();
      offUpdate();
      cache.clear();
    },
  };
}
