import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import type {
  ConnectedInboxProvider,
  MailConnection,
  MailConnectionRegistry,
} from "../../../inbox-signals/inbox-signal-types.js";
import type {
  MailClientInput,
  MailConnectionView,
  MailDisconnectResult,
  MailProviderView,
} from "../../shared/types.js";
import { MailConnectionFile, toView, UNREADABLE, type StoredConnection } from "./mail-connection-file.js";
import { MailOAuthClients } from "./mail-oauth-clients.js";
import { mailOAuthProvider } from "./mail-oauth-provider.js";
import { mailSignInError } from "./mail-sign-in-errors.js";
import { runOAuthLoopback } from "./oauth-loopback.js";
import {
  OAuthTokenError,
  refreshOAuthToken,
  revokeOAuthToken,
  type OAuthTokenResponse,
} from "./oauth-token-requests.js";

interface CachedToken { value: string; expiresAt: number }
export interface MailConnectionOAuthDependencies {
  provider: typeof mailOAuthProvider;
  authorize(input: Parameters<typeof runOAuthLoopback>[0]): Promise<OAuthTokenResponse>;
  refresh(input: Parameters<typeof refreshOAuthToken>[0]): Promise<OAuthTokenResponse>;
}

const RECONNECT_MESSAGE = "邮箱许可已过期或被撤销，请在设置中重新连接该邮箱";
const UNREADABLE_MESSAGE = "无法读取已保存的邮箱连接，请在设置中重新连接邮箱";

const DEFAULT_OAUTH: MailConnectionOAuthDependencies = {
  provider: mailOAuthProvider, authorize: runOAuthLoopback, refresh: refreshOAuthToken,
};

export class ElectronMailConnectionService implements MailConnectionRegistry {
  readonly #file: MailConnectionFile;
  readonly #clients: MailOAuthClients;
  readonly #tokens = new Map<string, CachedToken>();
  readonly #refreshes = new Map<string, Promise<string>>();
  #writeChain: Promise<void> = Promise.resolve();
  #signIn: AbortController | undefined;

  public constructor(
    apiBaseUrl: string,
    ownerId: string,
    private readonly oauth: MailConnectionOAuthDependencies = DEFAULT_OAUTH,
  ) {
    this.#file = new MailConnectionFile(apiBaseUrl, ownerId);
    this.#clients = new MailOAuthClients(apiBaseUrl, ownerId, oauth.provider);
  }

  public async providers(): Promise<MailProviderView[]> {
    const views = await this.#clients.views();
    // A file that cannot be read right now says nothing here; `list` reports that.
    const lost = await this.#file.read().catch(() => []) === UNREADABLE;
    return lost ? views.map((view) => ({ ...view, lost })) : views;
  }

  public saveClient(provider: ConnectedInboxProvider, input: MailClientInput): Promise<void> {
    return this.#enqueue(() => this.#clients.save(provider, input));
  }

  public removeClient(provider: ConnectedInboxProvider): Promise<void> {
    return this.#enqueue(async () => {
      const stored = await this.#file.read();
      if (stored !== UNREADABLE && stored.some((value) => value.provider === provider)) {
        throw new Error("请先断开使用这个客户端的邮箱");
      }
      await this.#clients.remove(provider);
    });
  }

  /** Lists nothing for an unreadable file: Settings then still offers 连接, which puts it aside. */
  public async list(): Promise<MailConnectionView[]> {
    const stored = await this.#file.read();
    if (stored === UNREADABLE) return [];
    const clients = new Map((await this.providers()).map((value) => [value.provider, value.clientId]));
    return stored.map((value) => toView(value, clients.get(value.provider) ?? undefined));
  }

  /** Only one sign-in waits for the browser: a new one replaces one that was left open. */
  public async connect(provider: ConnectedInboxProvider): Promise<MailConnectionView> {
    this.cancelConnect();
    const signIn = this.#signIn = new AbortController();
    try {
      return await this.#connect(provider, signIn.signal);
    } catch (cause) {
      throw mailSignInError(provider, cause);
    } finally {
      if (this.#signIn === signIn) this.#signIn = undefined;
    }
  }

  public cancelConnect(): void { this.#signIn?.abort(); }

  async #connect(provider: ConnectedInboxProvider, signal: AbortSignal): Promise<MailConnectionView> {
    const config = await this.#clients.config(provider);
    const tokens = await this.oauth.authorize({
      authorizationEndpoint: config.authorizationEndpoint,
      tokenEndpoint: config.tokenEndpoint, clientId: config.clientId,
      scopes: config.scopes, signal,
      ...(config.clientSecret ? { clientSecret: config.clientSecret } : {}),
      ...(config.redirect ? { redirect: config.redirect } : {}),
      ...(config.authorizationParameters
        ? { authorizationParameters: config.authorizationParameters } : {}),
    });
    const { readScope } = config;
    if (readScope && tokens.scope && !tokens.scope.split(" ").some((value) => readScope.test(value))) {
      throw new Error("登录时没有同意读取邮件的权限，请重新连接并勾选它");
    }
    const accountEmail = (await config.accountEmail(tokens.accessToken)).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/u.test(accountEmail)) throw new Error("邮箱服务没有返回有效的邮箱地址");
    let connection!: StoredConnection;
    await this.#mutate((connections) => {
      const existing = connections.find((value) =>
        value.provider === provider && value.accountEmail === accountEmail);
      connection = {
        id: existing?.id ?? uuidV7(), provider, accountEmail,
        scopes: tokens.scope ? tokens.scope.split(" ").filter(Boolean) : config.scopes,
        connectedAt: new Date().toISOString(), refreshToken: tokens.refreshToken,
        clientId: config.clientId,
      };
      return [...connections.filter((value) => value.id !== connection.id), connection];
    }, { replaceUnreadable: true });
    this.#tokens.set(connection.id, {
      value: tokens.accessToken,
      expiresAt: Date.now() + tokens.expiresIn * 1_000,
    });
    return toView(connection, config.clientId);
  }

  /** The local copy goes first: no network state can keep a mailbox connected. */
  public async disconnect(connectionId: string): Promise<MailDisconnectResult> {
    let removed!: StoredConnection;
    await this.#mutate((connections) => {
      const target = connections.find((value) => value.id === connectionId);
      if (!target) throw new Error("邮箱连接不存在");
      removed = target;
      return connections.filter((value) => value.id !== connectionId);
    });
    this.#tokens.delete(connectionId);
    const { provider, refreshToken } = removed;
    const endpoint = (await this.#clients.config(provider).catch(() => undefined))?.revocationEndpoint;
    return { provider, accessRevoked: Boolean(endpoint) && await revokeOAuthToken(endpoint!, refreshToken) };
  }

  public async get(connectionId: string): Promise<MailConnection> {
    const connection = (await this.#load()).find((value) => value.id === connectionId);
    if (!connection) throw new Error("邮箱连接不存在或不属于当前用户");
    const { id } = connection;
    return {
      ...toView(connection, connection.clientId), accessToken: () => this.#accessToken(id),
      rejectAccessToken: (token) => { if (this.#tokens.get(id)?.value === token) this.#tokens.delete(id); },
    };
  }

  public async clearAll(): Promise<void> {
    this.cancelConnect();
    await this.#enqueue(async () => {
      this.#tokens.clear();
      this.#clients.forget();
      await this.#file.clear();
    });
  }

  async #accessToken(connectionId: string): Promise<string> {
    const cached = this.#tokens.get(connectionId);
    if (cached && cached.expiresAt - Date.now() > 60_000) return cached.value;
    const existing = this.#refreshes.get(connectionId);
    if (existing) return existing;
    const refresh = this.#refresh(connectionId).finally(() => {
      this.#refreshes.delete(connectionId);
    });
    this.#refreshes.set(connectionId, refresh);
    return refresh;
  }

  async #refresh(connectionId: string): Promise<string> {
    const connections = await this.#load();
    const connection = connections.find((value) => value.id === connectionId);
    if (!connection) throw new Error("邮箱连接不存在");
    const config = await this.#clients.config(connection.provider);
    // A token belongs to the client it was issued to, and is not sent with another one.
    if (toView(connection, config.clientId).needsReconnect) throw new Error(RECONNECT_MESSAGE);
    const used = connection.refreshToken;
    const tokens = await this.oauth.refresh({
      tokenEndpoint: config.tokenEndpoint, clientId: config.clientId,
      ...(config.clientSecret ? { clientSecret: config.clientSecret } : {}),
      refreshToken: used, scopes: config.scopes,
    }).catch(async (cause: unknown) => {
      if (cause instanceof OAuthTokenError && cause.message === RECONNECT_MESSAGE) {
        await this.#markExpired(connectionId, used);
      }
      throw cause;
    });
    // 刷新期间连接可能被断开、清除或重新授权：重读最新列表，只轮换仍在用旧 token 的那一条。
    let exists = false;
    await this.#mutate((latest) => {
      const target = latest.find((value) => value.id === connectionId);
      exists = Boolean(target);
      if (target?.refreshToken !== used || tokens.refreshToken === used) return null;
      target.refreshToken = tokens.refreshToken;
      return latest;
    });
    if (!exists) throw new Error("邮箱连接不存在");
    this.#tokens.set(connectionId, {
      value: tokens.accessToken,
      expiresAt: Date.now() + tokens.expiresIn * 1_000,
    });
    return tokens.accessToken;
  }

  #markExpired(connectionId: string, refreshToken: string): Promise<void> {
    return this.#mutate((latest) => {
      const target = latest.find((value) => value.id === connectionId);
      if (target?.refreshToken !== refreshToken) return null;
      target.expired = true;
      return latest;
    });
  }

  async #load(): Promise<StoredConnection[]> {
    const stored = await this.#file.read();
    if (stored === UNREADABLE) throw new Error(UNREADABLE_MESSAGE);
    return stored;
  }

  /** Only a fresh sign-in may replace an unreadable file; anything else would discard it unasked. */
  #mutate(
    update: (latest: StoredConnection[]) => StoredConnection[] | null,
    options: { replaceUnreadable?: boolean } = {},
  ): Promise<void> {
    return this.#enqueue(async () => {
      const stored = options.replaceUnreadable ? await this.#file.read() : await this.#load();
      const values = update(stored === UNREADABLE ? [] : structuredClone(stored));
      if (values) await this.#file.save(values);
    });
  }

  #enqueue(task: () => Promise<void>): Promise<void> {
    const next = this.#writeChain.then(task);
    this.#writeChain = next.catch(() => undefined);
    return next;
  }
}
