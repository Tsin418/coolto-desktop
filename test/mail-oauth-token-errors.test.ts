import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

(globalThis as Record<string, unknown>).__cooltoMailTokenStub = { openExternal: async () => undefined };
const stubSource = "export const shell = globalThis.__cooltoMailTokenStub;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { refreshOAuthToken, runOAuthLoopback } = await import("../src/desktop/main/mail-connections/oauth-loopback.js");
const HTML = "<!DOCTYPE html><html><body>Bad Gateway</body></html>";
const realFetch = globalThis.fetch;

async function withTokenEndpoint<T>(response: () => Response, run: () => Promise<T>): Promise<T> {
  globalThis.fetch = (async () => response()) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = realFetch; }
}

const refresh = () => refreshOAuthToken({
  tokenEndpoint: "https://login.example/token", clientId: "client", refreshToken: "rt", scopes: ["Mail.Read"],
});
/** Follows the sign-in redirect the way the browser would, against the loopback listener. */
const connect = () => runOAuthLoopback({
  authorizationEndpoint: "https://login.example/authorize", tokenEndpoint: "https://login.example/token",
  clientId: "client", scopes: ["Mail.Read"],
  openExternal: async (value) => {
    const query = new URL(value).searchParams;
    const callback = new URL(query.get("redirect_uri")!);
    callback.search = new URLSearchParams({ state: query.get("state")!, code: "code" }).toString();
    await (await realFetch(callback)).text();
  },
});

test("a proxy or outage page from the token endpoint reports the HTTP status", async () => {
  const page = () => new Response(HTML, { status: 502, headers: { "content-type": "text/html" } });
  await assert.rejects(withTokenEndpoint(page, refresh), { message: "OAuth token refresh failed (502)" });
  await assert.rejects(withTokenEndpoint(page, connect), { message: "OAuth token exchange failed (502)" });
});

test("a 200 page that is not JSON is named as such", async () => {
  await assert.rejects(withTokenEndpoint(() => new Response(HTML), refresh),
    { message: "OAuth token refresh failed (200): response is not JSON" });
});

test("expired or revoked access asks for a new sign-in instead of showing a bare 400", async () => {
  const refused = (error: string) => () => Response.json({ error, error_description: "details" }, { status: 400 });
  for (const error of ["invalid_grant", "interaction_required"]) {
    await assert.rejects(withTokenEndpoint(refused(error), refresh), /许可已过期或被撤销.*重新连接/u);
  }
  await assert.rejects(withTokenEndpoint(refused("invalid_grant"), connect),
    { message: "OAuth token exchange failed (400): invalid_grant" });
});

test("other provider error codes are kept, unprintable ones are not", async () => {
  await assert.rejects(withTokenEndpoint(() => Response.json({ error: "invalid_client" }, { status: 401 }), refresh),
    { message: "OAuth token refresh failed (401): invalid_client" });
  await assert.rejects(withTokenEndpoint(() => Response.json({ error: "x y <b>" }, { status: 400 }), refresh),
    { message: "OAuth token refresh failed (400)" });
});

test("a valid token response still works for sign-in and refresh", async () => {
  const tokens = () => Response.json({ access_token: "at", refresh_token: "rt-2", expires_in: 60, scope: "Mail.Read" });
  assert.equal((await withTokenEndpoint(tokens, connect)).refreshToken, "rt-2");
  assert.equal((await withTokenEndpoint(() => Response.json({ access_token: "at" }), refresh)).refreshToken, "rt");
});
