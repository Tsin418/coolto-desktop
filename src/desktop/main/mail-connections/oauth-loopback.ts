import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";

import { shell } from "electron";
import type { MailOAuthRedirect } from "./mail-oauth-provider.js";
import { exchangeOAuthCode, type OAuthTokenResponse } from "./oauth-token-requests.js";

export { refreshOAuthToken, type OAuthTokenResponse } from "./oauth-token-requests.js";

const DEFAULT_REDIRECT: MailOAuthRedirect = { host: "127.0.0.1", path: "/oauth/callback" };
const DONE_PAGE = "可以关闭此页面并回到 Coolto。\nYou can close this page and return to Coolto.";

export async function runOAuthLoopback(input: {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret?: string;
  scopes: string[];
  redirect?: MailOAuthRedirect;
  authorizationParameters?: Record<string, string>;
  openExternal?: (url: string) => Promise<void>;
  /** The user gave up: stops waiting for the browser. */
  signal?: AbortSignal;
}): Promise<OAuthTokenResponse> {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(32).toString("base64url");
  const callback = await listenForCallback(state, input.redirect ?? DEFAULT_REDIRECT, input.signal);
  try {
    const authorization = new URL(input.authorizationEndpoint);
    authorization.search = new URLSearchParams({
      client_id: input.clientId,
      redirect_uri: callback.redirectUri,
      response_type: "code",
      scope: input.scopes.join(" "),
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      ...input.authorizationParameters,
    }).toString();
    await (input.openExternal ?? shell.openExternal)(authorization.toString());
    const code = await callback.result;
    return await exchangeOAuthCode({ ...input, redirectUri: callback.redirectUri, code, verifier });
  } finally {
    callback.close();
  }
}

async function listenForCallback(
  expectedState: string, redirect: MailOAuthRedirect, signal?: AbortSignal,
): Promise<{ redirectUri: string; result: Promise<string>; close: () => void }> {
  let resolveCode!: (value: string) => void;
  let rejectCode!: (error: Error) => void;
  const result = new Promise<string>((resolve, reject) => {
    resolveCode = resolve; rejectCode = reject;
  });
  const server = createServer((request, response) => {
    const target = request.url ?? "/";
    // An error thrown in here would end up as a crash message in front of the user.
    if (!URL.canParse(target, "http://127.0.0.1")) {
      response.writeHead(400).end(); return;
    }
    const url = new URL(target, "http://127.0.0.1");
    if (url.pathname !== (redirect.path || "/")) {
      response.writeHead(404).end(); return;
    }
    const code = url.searchParams.get("code");
    const error = url.searchParams.get("error");
    // Any page can call this port. Only the sign-in that was started knows the state.
    if (url.searchParams.get("state") !== expectedState || !code && !error) {
      response.writeHead(400).end(); return;
    }
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" }).end(DONE_PAGE);
    if (code && !error) resolveCode(code);
    else rejectCode(new Error(`OAuth authorization failed: ${error}`));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("OAuth loopback listener failed");
  const timeout = setTimeout(() => rejectCode(new Error("OAuth authorization timed out")), 300_000);
  const abort = (): void => rejectCode(new Error("已取消登录邮箱"));
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const settled = result.finally(() => clearTimeout(timeout));
  // After an early failure (browser not opened, bad URL) nobody awaits the
  // callback; a late rejection must not surface as an unhandled rejection.
  settled.catch(() => undefined);
  return {
    redirectUri: `http://${redirect.host}:${address.port}${redirect.path}`,
    result: settled,
    close: () => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      server.close();
    },
  };
}
