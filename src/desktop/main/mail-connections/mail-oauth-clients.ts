import type { ConnectedInboxProvider } from "../../../inbox-signals/inbox-signal-types.js";
import type { MailClientInput, MailProviderView } from "../../shared/types.js";
import { mailClientFromEnvironment, normalizeMailClient } from "./mail-oauth-client.js";
import { MailOAuthClientFile } from "./mail-oauth-client-file.js";
import { mailOAuthProvider, type MailOAuthProviderConfig } from "./mail-oauth-provider.js";

/** Which OAuth client each provider uses: the one entered in Settings, else the environment's. */
export class MailOAuthClients {
  readonly #file: MailOAuthClientFile;

  public constructor(
    apiBaseUrl: string, ownerId: string,
    private readonly provider: typeof mailOAuthProvider,
  ) {
    this.#file = new MailOAuthClientFile(apiBaseUrl, ownerId);
  }

  public async config(provider: ConnectedInboxProvider): Promise<MailOAuthProviderConfig> {
    const config = await this.#config(provider);
    if (!config) throw new Error("还没有填写这个邮箱的客户端 ID，请先在设置中填写");
    return config;
  }

  public async views(): Promise<MailProviderView[]> {
    const saved = await this.#file.read();
    return Promise.all((["gmail", "outlook"] as const).map(async (provider) => {
      const config = await this.#config(provider);
      return {
        provider,
        configured: Boolean(config),
        requiredReadScope: provider === "gmail" ? "gmail.readonly" as const : "Mail.Read" as const,
        sendPermissionRequested: false as const,
        source: saved[provider] ? "saved" as const : config ? "environment" as const : "none" as const,
        clientId: config?.clientId ?? null,
        hasClientSecret: Boolean(config?.clientSecret),
      };
    }));
  }

  public async save(provider: ConnectedInboxProvider, input: MailClientInput): Promise<void> {
    const current = (await this.#file.read())[provider] ?? mailClientFromEnvironment(provider);
    await this.#file.set(provider, normalizeMailClient(provider, input, current));
  }

  public remove(provider: ConnectedInboxProvider): Promise<void> {
    return this.#file.set(provider, undefined);
  }

  public forget(): void { this.#file.forget(); }

  async #config(provider: ConnectedInboxProvider): Promise<MailOAuthProviderConfig | undefined> {
    return this.provider(provider, (await this.#file.read())[provider]);
  }
}
