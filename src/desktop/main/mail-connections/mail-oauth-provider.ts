import type { ConnectedInboxProvider } from "../../../inbox-signals/inbox-signal-types.js";
import { fetchMailJson, record, string } from "../../../inbox-signals/mail-http.js";
import { mailClientFromEnvironment, type MailOAuthClient } from "./mail-oauth-client.js";

/** Where the provider sends the browser back to. The port is chosen per sign-in. */
export interface MailOAuthRedirect { host: "127.0.0.1" | "localhost"; path: "" | "/oauth/callback" }

export interface MailOAuthProviderConfig {
  provider: ConnectedInboxProvider;
  clientId: string;
  clientSecret?: string;
  redirect?: MailOAuthRedirect;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  revocationEndpoint?: string;
  scopes: string[];
  /** The scope reading mail needs, as the provider reports it back. */
  readScope?: RegExp;
  authorizationParameters?: Record<string, string>;
  accountEmail(accessToken: string): Promise<string>;
}

export function mailOAuthProvider(
  provider: ConnectedInboxProvider,
  client: MailOAuthClient | undefined = mailClientFromEnvironment(provider),
): MailOAuthProviderConfig | undefined {
  if (!client) return undefined;
  if (provider === "gmail") {
    return {
      provider, ...client,
      redirect: { host: "127.0.0.1", path: "/oauth/callback" },
      authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenEndpoint: "https://oauth2.googleapis.com/token",
      revocationEndpoint: "https://oauth2.googleapis.com/revoke",
      scopes: [
        "https://www.googleapis.com/auth/gmail.readonly",
      ],
      readScope: /\/auth\/gmail\.readonly$/u,
      authorizationParameters: { access_type: "offline", prompt: "consent" },
      accountEmail: async (token) => {
        const profile = record(await fetchMailJson(
          "https://gmail.googleapis.com/gmail/v1/users/me/profile", token,
        ), "Gmail profile");
        return string(profile.emailAddress, "Gmail account email");
      },
    };
  }
  return {
    provider, clientId: client.clientId,
    // The portal's text box takes http://localhost and ignores the port, but no 127.0.0.1.
    // The path must match what was registered, so there is none.
    redirect: { host: "localhost", path: "" },
    authorizationEndpoint: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenEndpoint: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["openid", "profile", "email", "offline_access", "User.Read", "Mail.Read"],
    readScope: /(?:^|\/)mail\.read$/iu,
    // Without it a browser that is signed in elsewhere picks an account by itself.
    authorizationParameters: { prompt: "select_account" },
    accountEmail: async (token) => {
      const profile = record(await fetchMailJson(
        "https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName", token,
      ), "Microsoft profile");
      const value = profile.mail ?? profile.userPrincipalName;
      return string(value, "Microsoft account email");
    },
  };
}
