import type {
  AnyMessageContent,
  InteractiveResponse,
  proto,
  WAMessage,
  WAMessageKey,
} from '../baileys.js';
import type { ArbClient, WaitForMessageOptions } from '../client/create-client.js';
import type { DownloadIncomingMediaOptions, IncomingMediaInfo } from '../messages/incoming.js';
import type { InteractiveBuildResult } from '../messages/interactive.js';
import type { SessionStore } from './session.js';

export type NextFn = () => Promise<void>;

export interface BotCommandMeta {
  description?: string;
  usage?: string;
  category?: string;
  hidden?: boolean;
}

export interface BotCommandInfo extends BotCommandMeta {
  name: string;
  aliases: string[];
}

export interface BotAskOptions extends WaitForMessageOptions {
  /** Allow any group participant to answer instead of locking to `ctx.sender` in groups. */
  anySender?: boolean;
}

export interface BotAskTextOptions extends BotAskOptions {
  cancelWords?: readonly string[];
  validate?: (text: string) => boolean | string | Promise<boolean | string>;
  maxAttempts?: number;
  retryPrompt?: string;
}

export interface BotAskChoiceOptions extends BotAskOptions {
  cancelWords?: readonly string[];
  invalidMessage?: string;
}

export interface BotContext<TSession = Record<string, unknown>> {
  readonly client: ArbClient;
  readonly message: WAMessage;
  readonly quoted: WAMessage | undefined;
  readonly targetMessage: WAMessage;
  readonly jid: string;
  readonly sender: string;
  readonly isGroup: boolean;
  readonly text: string | undefined;
  readonly media: IncomingMediaInfo | undefined;
  readonly interactive: InteractiveResponse | undefined;
  readonly command: string | undefined;
  readonly args: string[];
  readonly rawArgs: string;
  readonly sessionKey: string;
  session: TSession | undefined;
  setSession(value: TSession): Promise<void>;
  clearSession(): Promise<void>;
  reply(text: string, opts?: { mentions?: string[] }): Promise<WAMessage | undefined>;
  replyContent(content: AnyMessageContent): Promise<WAMessage | undefined>;
  send(content: AnyMessageContent): Promise<WAMessage | undefined>;
  sendInteractive(
    built: InteractiveBuildResult | proto.IMessage,
    opts?: { useFallback?: boolean },
  ): Promise<WAMessage | undefined>;
  react(emoji: string, target?: WAMessage | WAMessageKey): Promise<WAMessage | undefined>;
  edit(target: WAMessage | WAMessageKey, text: string): Promise<WAMessage | undefined>;
  unsend(target?: WAMessage | WAMessageKey): Promise<WAMessage | undefined>;
  downloadMedia(
    target?: WAMessage,
    opts?: Omit<DownloadIncomingMediaOptions, 'type'>,
  ): Promise<Buffer>;
  resolvePhone(jid?: string): Promise<string | undefined>;
  withTyping<T>(fn: () => Promise<T>): Promise<T>;
  ask(prompt: string | AnyMessageContent, opts?: BotAskOptions): Promise<WAMessage>;
  askText(
    prompt: string | AnyMessageContent,
    opts?: BotAskTextOptions,
  ): Promise<string | undefined>;
  askChoice<TChoice extends string>(
    prompt: string,
    choices: readonly TChoice[],
    opts?: BotAskChoiceOptions,
  ): Promise<{ index: number; value: TChoice } | undefined>;
}

export type BotMiddleware<TSession = Record<string, unknown>> = (
  ctx: BotContext<TSession>,
  next: NextFn,
) => Promise<void> | void;

export type BotHandler<TSession = Record<string, unknown>> = (
  ctx: BotContext<TSession>,
) => Promise<void> | void;

export type BotErrorHandler<TSession = Record<string, unknown>> = (
  error: unknown,
  ctx?: BotContext<TSession>,
) => Promise<void> | void;

export interface BotOptions<TSession = Record<string, unknown>> {
  prefixes?: string[];
  ignoreFromMe?: boolean;
  ignoreStatusBroadcast?: boolean;
  dedupeMaxIds?: number;
  sessionKey?: 'chat' | 'sender' | 'chat-sender';
  sessions?: SessionStore<TSession>;
}
