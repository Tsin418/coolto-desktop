import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import type {
  ConnectedInboxProvider,
  MailConnection,
  MailConnectionRegistry,
} from "../../../inbox-signals/inbox-signal-types.js";
import type { MailConnectionView, MailProviderView } from "../../shared/types.js";
import { MailConnectionFile, UNREADABLE, type StoredConnection } from "./mail-connection-file.js";
import { mailOAuthProvider, type MailOAuthProviderConfig } from "./mail-oauth-provider.js";
import {
  refreshOAuthToken,
  runOAuthLoopback,
  type OAuthTokenResponse,
} from "./oauth-loopback.js";

interface CachedToken { value: string; expiresAt: number }
export interface MailConnectionOAuthDependencies {
  provider(value: ConnectedInboxProvider): MailOAuthProviderConfig | undefined;
  authorize(input: Parameters<typeof runOAuthLoopback>[0]): Promise<OAuthTokenResponse>;
  refresh(input: Parameters<typeof refreshOAuthToken>[0]): Promise<OAuthTokenResponse>;
}

const UNREADABLE_MESSAGE = "无法读取已保存的邮箱连接，请在设置中重新连接邮箱";

const DEFAULT_OAUTH: MailConnectionOAuthDependencies = {
  provider: mailOAuthProvider, authorize: runOAuthLoopback, refresh: refreshOAuthToken,
};

export class ElectronMailConnectionService implements MailConnectionRegistry {
  readonly #file: MailConnectionFile;
  readonly #tokens = new Map<string, CachedToken>();
  readonly #refreshes = new Map<string, Promise<string>>();
  #writeChain: Promise<void> = Promise.resolve();
  public constructor(
    apiBaseUrl: string,
    ownerId: string,
    private readonly oauth: MailConnectionOAuthDependencies = DEFAULT_OAUTH,
  ) {
    this.#file = new MailConnectionFile(apiBaseUrl, ownerId);
  }

  public providers(): MailProviderView[] {
    return (["gmail", "outlook"] as const).map((provider) => ({
      provider,
      configured: Boolean(this.oauth.provider(provider)),
      requiredReadScope: provider === "gmail" ? "gmail.readonly" : "Mail.Read",
      sendPermissionRequested: false,
    }));
  }

  /** Lists nothing for an unreadable file: Settings then still offers 连接, which replaces it. */
  public async list(): Promise<MailConnectionView[]> {
    const stored = await this.#file.read();
    return stored === UNREADABLE ? [] : stored.map(toView);
  }

  public async connect(provider: ConnectedInboxProvider): Promise<MailConnectionView> {
    const config = this.oauth.provider(provider);
    if (!config) throw new Error(`${provider} OAuth Client ID 尚未配置`);
    const tokens = await this.oauth.authorize({
      authorizationEndpoint: config.authorizationEndpoint,
      tokenEndpoint: config.tokenEndpoint, clientId: config.clientId,
      scopes: config.scopes,
      ...(config.authorizationParameters
        ? { authorizationParameters: config.authorizationParameters } : {}),
    });
    const accountEmail = (await config.accountEmail(tokens.accessToken)).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/u.test(accountEmail)) throw new Error("邮箱 Provider 未返回有效账号");
    let connection!: StoredConnection;
    await this.#mutate((connections) => {
      const existing = connections.find((value) =>
        value.provider === provider && value.accountEmail === accountEmail);
      connection = {
        id: existing?.id ?? uuidV7(), provider, accountEmail,
        scopes: tokens.scope ? tokens.scope.split(" ").filter(Boolean) : config.scopes,
        connectedAt: new Date().toISOString(), refreshToken: tokens.refreshToken,
      };
      return [...connections.filter((value) => value.id !== connection.id), connection];
    }, { replaceUnreadable: true });
    this.#tokens.set(connection.id, {
      value: tokens.accessToken,
      expiresAt: Date.now() + tokens.expiresIn * 1_000,
    });
    return toView(connection);
  }

  public async disconnect(connectionId: string): Promise<void> {
    await this.#mutate((connections) => {
      if (!connections.some((value) => value.id === connectionId)) {
        throw new Error("邮箱连接不存在");
      }
      return connections.filter((value) => value.id !== connectionId);
    });
    this.#tokens.delete(connectionId);
  }

  public async get(connectionId: string): Promise<MailConnection> {
    const connection = (await this.#load()).find((value) => value.id === connectionId);
    if (!connection) throw new Error("邮箱连接不存在或不属于当前用户");
    return { ...toView(connection), accessToken: () => this.#accessToken(connection.id) };
  }

  public async clearAll(): Promise<void> {
    await this.#enqueue(async () => {
      this.#tokens.clear();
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
    const config = this.oauth.provider(connection.provider);
    if (!config) throw new Error(`${connection.provider} OAuth Client ID 尚未配置`);
    const used = connection.refreshToken;
    const tokens = await this.oauth.refresh({
      tokenEndpoint: config.tokenEndpoint, clientId: config.clientId,
      refreshToken: used, scopes: config.scopes,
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

function toView(value: StoredConnection): MailConnectionView {
  const { refreshToken: _secret, ...view } = structuredClone(value);
  return view;
}
