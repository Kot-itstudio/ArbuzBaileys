import type { GroupManager } from '../groups/group-manager.js';
import { isSameUser } from '../client/jid.js';
import type { BotMiddleware } from './types.js';

export function onlyGroup<TSession>(
  deniedMessage = 'This command can only be used in groups.',
): BotMiddleware<TSession> {
  return async (ctx, next) => {
    if (!ctx.isGroup) {
      if (deniedMessage) await ctx.reply(deniedMessage);
      return;
    }
    await next();
  };
}

export function onlyPrivate<TSession>(
  deniedMessage = 'This command can only be used in private chats.',
): BotMiddleware<TSession> {
  return async (ctx, next) => {
    if (ctx.isGroup) {
      if (deniedMessage) await ctx.reply(deniedMessage);
      return;
    }
    await next();
  };
}

export function onlyOwner<TSession>(
  owners: readonly string[],
  deniedMessage = 'This command is restricted to bot owners.',
): BotMiddleware<TSession> {
  return async (ctx, next) => {
    const allowed = owners.some((owner) => {
      if (owner.includes('@')) return isSameUser(owner, ctx.sender);
      const normalized = `${owner.replace(/\D/g, '')}@s.whatsapp.net`;
      return isSameUser(normalized, ctx.sender);
    });
    if (!allowed) {
      if (deniedMessage) await ctx.reply(deniedMessage);
      return;
    }
    await next();
  };
}

export function onlyAdmin<TSession>(
  groups: GroupManager,
  deniedMessage = 'Only group admins can run this command.',
): BotMiddleware<TSession> {
  return async (ctx, next) => {
    if (!ctx.isGroup) return;
    const ok = await groups.isAdmin(ctx.jid, ctx.sender);
    if (!ok) {
      if (deniedMessage) await ctx.reply(deniedMessage);
      return;
    }
    await next();
  };
}

export function onlyBotAdmin<TSession>(
  groups: GroupManager,
  deniedMessage = 'I need admin permissions to perform this action.',
): BotMiddleware<TSession> {
  return async (ctx, next) => {
    if (!ctx.isGroup) return;
    const ok = await groups.isBotAdmin(ctx.jid);
    if (!ok) {
      if (deniedMessage) await ctx.reply(deniedMessage);
      return;
    }
    await next();
  };
}

export function cooldown<TSession>(
  ms: number,
  opts: { scope?: 'sender' | 'chat'; message?: string } = {},
): BotMiddleware<TSession> {
  const lastUsed = new Map<string, number>();
  return async (ctx, next) => {
    const key = opts.scope === 'chat' ? ctx.jid : ctx.sender;
    const now = Date.now();
    const prev = lastUsed.get(key) ?? 0;
    const remaining = prev + ms - now;
    if (remaining > 0) {
      if (opts.message) {
        await ctx.reply(opts.message.replace('{seconds}', String(Math.ceil(remaining / 1000))));
      }
      return;
    }
    lastUsed.set(key, now);
    if (lastUsed.size > 2000) {
      const oldest = lastUsed.keys().next().value;
      if (oldest !== undefined) lastUsed.delete(oldest);
    }
    await next();
  };
}

export interface RateLimitOptions {
  max: number;
  windowMs: number;
  scope?: 'sender' | 'chat';
  message?: string;
}

/**
 * Sliding-window rate limiter middleware that caps how many times a sender or chat
 * can invoke matching routes within `windowMs`.
 */
export function rateLimit<TSession>(opts: RateLimitOptions): BotMiddleware<TSession> {
  const max = Math.max(1, Math.floor(opts.max));
  const windowMs = Math.max(1, opts.windowMs);
  const buckets = new Map<string, number[]>();

  return async (ctx, next) => {
    const key = opts.scope === 'chat' ? ctx.jid : ctx.sender;
    const now = Date.now();
    const recent = (buckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= max) {
      const retryAfterSec = Math.ceil(((recent[0] ?? now) + windowMs - now) / 1000);
      if (opts.message) {
        await ctx.reply(opts.message.replace('{seconds}', String(Math.max(1, retryAfterSec))));
      }
      return;
    }
    recent.push(now);
    buckets.set(key, recent);
    if (buckets.size > 2000) {
      const oldest = buckets.keys().next().value;
      if (oldest !== undefined) buckets.delete(oldest);
    }
    await next();
  };
}
