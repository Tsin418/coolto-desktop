export interface OAuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope: string;
}

/** The provider's own answer, kept apart from the message so that the app can word it. */
export class OAuthTokenError extends Error {
  public constructor(message: string, readonly code: string, readonly description: string) {
    super(message);
  }
}

interface TokenClient { tokenEndpoint: string; clientId: string; clientSecret?: string; scopes: string[] }

export async function exchangeOAuthCode(input: TokenClient & {
  redirectUri: string; code: string; verifier: string; signal?: AbortSignal;
}): Promise<OAuthTokenResponse> {
  const response = await postForm(input.tokenEndpoint, {
    ...clientFields(input), code: input.code,
    redirect_uri: input.redirectUri, grant_type: "authorization_code",
    code_verifier: input.verifier, scope: input.scopes.join(" "),
  }, input.signal);
  return readTokens(await tokenResponse(response, "exchange"), true);
}

export async function refreshOAuthToken(
  input: TokenClient & { refreshToken: string },
): Promise<OAuthTokenResponse> {
  const response = await postForm(input.tokenEndpoint, {
    ...clientFields(input), refresh_token: input.refreshToken,
    grant_type: "refresh_token", scope: input.scopes.join(" "),
  });
  const tokens = readTokens(await tokenResponse(response, "refresh"), false);
  return { ...tokens, refreshToken: tokens.refreshToken || input.refreshToken };
}

/** True once the provider no longer honours the token. Never throws: the local copy is gone already. */
export async function revokeOAuthToken(endpoint: string, token: string): Promise<boolean> {
  try {
    const response = await postForm(endpoint, { token }, AbortSignal.timeout(10_000));
    if (response.ok) return true;
    const value = await response.json().catch(() => undefined) as { error?: unknown } | undefined;
    // Expired or revoked before: there is no access left to end.
    return value?.error === "invalid_token";
  } catch {
    return false;
  }
}

function clientFields(input: TokenClient): Record<string, string> {
  return { client_id: input.clientId, ...(input.clientSecret ? { client_secret: input.clientSecret } : {}) };
}

function postForm(url: string, fields: Record<string, string>, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(30_000);
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
}

/** A proxy or an outage answers with an HTML page: report the status, not a JSON parse error. */
async function tokenResponse(
  response: Response, step: "exchange" | "refresh",
): Promise<Record<string, unknown>> {
  const parsed = await response.json().catch(() => undefined) as unknown;
  const value = parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown> : undefined;
  if (response.ok && value) return value;
  const description = typeof value?.error_description === "string" ? value.error_description : "";
  // Revoked, or run out: Google ends the access of an app in "testing" after 7 days.
  if (step === "refresh" && (value?.error === "invalid_grant" || value?.error === "interaction_required")) {
    throw new OAuthTokenError("邮箱许可已过期或被撤销，请在设置中重新连接该邮箱", value.error, description);
  }
  const code = typeof value?.error === "string" && /^[\w.-]{1,64}$/u.test(value.error)
    ? value.error : response.ok ? "response is not JSON" : "";
  throw new OAuthTokenError(
    `OAuth token ${step} failed (${response.status})${code ? `: ${code}` : ""}`, code, description,
  );
}

function readTokens(value: Record<string, unknown>, requireRefresh: boolean): OAuthTokenResponse {
  const accessToken = typeof value.access_token === "string" ? value.access_token : "";
  const refreshToken = typeof value.refresh_token === "string" ? value.refresh_token : "";
  const expiresIn = typeof value.expires_in === "number" ? value.expires_in : 3600;
  if (!accessToken || requireRefresh && !refreshToken) {
    throw new Error("OAuth response 缺少 access/refresh token");
  }
  return {
    accessToken, refreshToken, expiresIn,
    scope: typeof value.scope === "string" ? value.scope : "",
  };
}
