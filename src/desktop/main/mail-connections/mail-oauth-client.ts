import type { ConnectedInboxProvider } from "../../../inbox-signals/inbox-signal-types.js";
import type { MailClientInput } from "../../shared/types.js";

/** An OAuth client the user registered with the provider. Outlook uses a public one without a secret. */
export interface MailOAuthClient { clientId: string; clientSecret?: string }

const GOOGLE_CLIENT_ID = /^[\w-]{10,200}\.apps\.googleusercontent\.com$/u;
const MICROSOFT_CLIENT_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu;
const SECRET = /^[\x21-\x7e]{8,300}$/u;

export function mailClientFromEnvironment(
  provider: ConnectedInboxProvider,
): MailOAuthClient | undefined {
  if (provider === "outlook") {
    const clientId = process.env.COOLTO_MICROSOFT_OAUTH_CLIENT_ID?.trim();
    return clientId ? { clientId } : undefined;
  }
  const clientId = process.env.COOLTO_GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.COOLTO_GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  return clientId ? { clientId, ...(clientSecret ? { clientSecret } : {}) } : undefined;
}

/** Refuses what the provider can never accept, so that a saved client is worth a sign-in. */
export function normalizeMailClient(
  provider: ConnectedInboxProvider,
  input: MailClientInput,
  saved: MailOAuthClient | undefined,
): MailOAuthClient {
  const clientId = input.clientId.trim();
  if (provider === "outlook") {
    if (!MICROSOFT_CLIENT_ID.test(clientId)) {
      throw new Error("请填写应用注册“概述”页上的应用程序(客户端) ID，形如 11111111-2222-3333-4444-555555555555");
    }
    return { clientId: clientId.toLowerCase() };
  }
  if (!GOOGLE_CLIENT_ID.test(clientId)) {
    throw new Error("Google 客户端 ID 应以 .apps.googleusercontent.com 结尾，请从 Google Cloud 控制台完整复制");
  }
  const clientSecret = input.clientSecret?.trim() ||
    (saved?.clientId === clientId ? saved.clientSecret : undefined);
  if (!clientSecret || !SECRET.test(clientSecret)) {
    throw new Error("请填写这个客户端的客户端密钥，Google 在创建桌面应用客户端时会同时给出");
  }
  return { clientId, clientSecret };
}
