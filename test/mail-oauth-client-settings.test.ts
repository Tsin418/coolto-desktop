import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

delete process.env.COOLTO_GOOGLE_OAUTH_CLIENT_ID;
delete process.env.COOLTO_GOOGLE_OAUTH_CLIENT_SECRET;
delete process.env.COOLTO_MICROSOFT_OAUTH_CLIENT_ID;

const userData = await mkdtemp(join(tmpdir(), "coolto-mail-client-"));
const realFetch = globalThis.fetch;
/** What the user's system browser does with the sign-in address the app opens. */
let browser: (url: URL) => Promise<void> = async () => undefined;
(globalThis as Record<string, unknown>).__cooltoMailClientStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(Buffer.from(value, "utf8").toString("base64"), "utf8"),
    decryptString: (value: Buffer) => Buffer.from(value.toString("utf8"), "base64").toString("utf8"),
  },
  shell: { openExternal: async (url: string) => browser(new URL(url)) },
};
const stubSource = "const s = globalThis.__cooltoMailClientStub; export const app = s.app; export const safeStorage = s.safeStorage; export const shell = s.shell;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { GmailInboxAdapter } = await import("../src/inbox-signals/gmail-inbox-adapter.js");
const { ElectronMailConnectionService } = await import(
  "../src/desktop/main/mail-connections/electron-mail-connection-service.js"
);
const GOOGLE_ID = "123456789012-abcdefghijklmnop.apps.googleusercontent.com";
const GOOGLE_SECRET = "GOCSPX-test-only-secret-value";
const MICROSOFT_ID = "11111111-2222-3333-4444-555555555555";

interface Call { url: URL; form: URLSearchParams }
let calls: Call[] = [];
let tokenAnswer: (form: URLSearchParams) => Response;
let revokeAnswer: () => Response | Promise<Response>;
let profileAnswer: () => Response;

test.beforeEach(() => {
  calls = [];
  browser = signIn();
  tokenAnswer = (form) => Response.json({
    access_token: "at", refresh_token: form.get("refresh_token") ?? "rt-1", expires_in: 0,
    scope: form.get("scope") ?? "",
  });
  revokeAnswer = () => new Response("{}", { status: 200 });
  profileAnswer = () => Response.json({ emailAddress: "me@example.com", mail: "me@example.com" });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const form = new URLSearchParams(String(init?.body ?? ""));
    calls.push({ url, form });
    if (url.href === "https://oauth2.googleapis.com/revoke") return revokeAnswer();
    if (url.pathname.endsWith("/token")) return tokenAnswer(form);
    if (url.hostname === "gmail.googleapis.com" || url.hostname === "graph.microsoft.com") return profileAnswer();
    throw new Error(`unexpected request ${url.href}`);
  }) as typeof fetch;
});
test.after(async () => {
  globalThis.fetch = realFetch;
  await rm(userData, { recursive: true, force: true, maxRetries: 5 });
});

let redirectUri = "";
/** Finishes the sign-in: goes back to the address the app asked for, as the provider does. */
function signIn(answer: Record<string, string> = { code: "code" }) {
  return async (url: URL): Promise<void> => {
    redirectUri = url.searchParams.get("redirect_uri")!;
    const callback = new URL(redirectUri);
    callback.search = new URLSearchParams({ state: url.searchParams.get("state")!, ...answer }).toString();
    void realFetch(callback).then((response) => response.text()).catch(() => undefined);
  };
}
let owner = 0;
const open = (name = `owner-${owner += 1}`) => new ElectronMailConnectionService("https://api.example", name);

test("a mailbox can be connected with a client ID entered in Settings, without environment variables", async () => {
  const service = open("settings-google");
  assert.deepEqual((await service.providers()).map((value) => value.configured), [false, false]);

  await service.saveClient("gmail", { clientId: ` ${GOOGLE_ID} `, clientSecret: GOOGLE_SECRET });
  const view = (await service.providers())[0]!;
  assert.deepEqual(
    [view.configured, view.source, view.clientId, view.hasClientSecret],
    [true, "saved", GOOGLE_ID, true],
  );
  assert.doesNotMatch(JSON.stringify(view), /GOCSPX/u, "the secret never comes back to the interface");

  const connection = await service.connect("gmail");
  assert.equal(connection.accountEmail, "me@example.com");
  const exchange = calls.find((call) => call.form.get("grant_type") === "authorization_code")!;
  assert.equal(exchange.form.get("client_id"), GOOGLE_ID);
  assert.equal(exchange.form.get("client_secret"), GOOGLE_SECRET, "Google refuses a desktop client without its secret");
  assert.ok(exchange.form.get("code_verifier"));

  const restarted = open("settings-google");
  assert.equal(await (await restarted.get(connection.id)).accessToken(), "at");
  const refresh = calls.find((call) => call.form.get("grant_type") === "refresh_token")!;
  assert.equal(refresh.form.get("client_secret"), GOOGLE_SECRET);
});

test("the saved client is encrypted on disk and survives an ID-only change of nothing", async () => {
  const service = open("settings-disk");
  await service.saveClient("gmail", { clientId: GOOGLE_ID, clientSecret: GOOGLE_SECRET });
  const root = join(userData, "mail-connections");
  for (const scope of await readdir(root)) {
    for (const name of await readdir(join(root, scope))) {
      assert.doesNotMatch(await readFile(join(root, scope, name), "utf8"), /GOCSPX|googleusercontent/u);
    }
  }
  await service.saveClient("gmail", { clientId: GOOGLE_ID });
  assert.equal((await service.providers())[0]!.hasClientSecret, true, "an empty secret field keeps the saved one");
  await assert.rejects(
    service.saveClient("gmail", { clientId: GOOGLE_ID.replace("123", "999") }), /客户端密钥/u,
    "the saved secret belongs to the other client",
  );
});

test("input that can never work is refused before it is saved", async () => {
  const service = open();
  await assert.rejects(service.saveClient("gmail", { clientId: "me@gmail.com", clientSecret: "x" }), /apps\.googleusercontent\.com/u);
  await assert.rejects(service.saveClient("outlook", { clientId: "my app" }), /应用程序\(客户端\) ID/u);
  assert.deepEqual((await service.providers()).map((value) => value.configured), [false, false]);
});

test("Outlook signs in through http://localhost, the address its portal accepts, and sends no secret", async () => {
  const service = open();
  await service.saveClient("outlook", { clientId: MICROSOFT_ID.toUpperCase(), clientSecret: "ignored" });
  await service.connect("outlook");
  assert.match(redirectUri, /^http:\/\/localhost:\d+$/u);
  const exchange = calls.find((call) => call.form.get("grant_type") === "authorization_code")!;
  assert.equal(exchange.form.get("redirect_uri"), redirectUri);
  assert.equal(exchange.form.has("client_secret"), false);
});

test("disconnecting revokes the Google access as well as deleting it here", async () => {
  const service = open("revoke");
  await service.saveClient("gmail", { clientId: GOOGLE_ID, clientSecret: GOOGLE_SECRET });
  const { id } = await service.connect("gmail");
  assert.deepEqual(await service.disconnect(id), { provider: "gmail", accessRevoked: true });
  const revoke = calls.find((call) => call.url.pathname === "/revoke")!;
  assert.equal(revoke.form.get("token"), "rt-1");
  assert.deepEqual(await open("revoke").list(), []);
});

test("disconnecting works offline and says that the access was not revoked", async () => {
  const service = open("revoke-offline");
  await service.saveClient("gmail", { clientId: GOOGLE_ID, clientSecret: GOOGLE_SECRET });
  const { id } = await service.connect("gmail");
  revokeAnswer = () => Promise.reject(new TypeError("fetch failed"));
  assert.deepEqual(await service.disconnect(id), { provider: "gmail", accessRevoked: false });
  assert.deepEqual(await open("revoke-offline").list(), []);
});

test("Microsoft has no revocation endpoint: the result says so and nothing is sent", async () => {
  const service = open();
  await service.saveClient("outlook", { clientId: MICROSOFT_ID });
  const { id } = await service.connect("outlook");
  calls = [];
  assert.deepEqual(await service.disconnect(id), { provider: "outlook", accessRevoked: false });
  assert.deepEqual(calls, []);
});

test("a revoked mailbox stays marked for a new sign-in until it is connected again", async () => {
  const service = open("expired");
  await service.saveClient("gmail", { clientId: GOOGLE_ID, clientSecret: GOOGLE_SECRET });
  const { id } = await service.connect("gmail");
  const works = tokenAnswer;
  tokenAnswer = () => Response.json({ error: "invalid_grant" }, { status: 400 });
  await assert.rejects((await service.get(id)).accessToken(), /重新连接/u);
  assert.equal((await open("expired").list())[0]!.needsReconnect, true);
  tokenAnswer = works;
  assert.equal((await service.connect("gmail")).id, id, "tasks that use this mailbox keep working");
  assert.equal((await open("expired").list())[0]!.needsReconnect, false);
});

test("access that was revoked while the token still looked valid is noticed at once", async () => {
  const service = open();
  await service.saveClient("gmail", { clientId: GOOGLE_ID, clientSecret: GOOGLE_SECRET });
  const works = tokenAnswer;
  tokenAnswer = (form) => Response.json({ ...{ access_token: "at", refresh_token: "rt", expires_in: 3600 }, scope: form.get("scope") });
  const { id } = await service.connect("gmail");
  tokenAnswer = () => Response.json({ error: "invalid_grant" }, { status: 400 });
  profileAnswer = () => Response.json({ error: { code: 401, status: "UNAUTHENTICATED" } }, { status: 401 });
  await assert.rejects(new GmailInboxAdapter().fetch({
    connection: await service.get(id), cursor: null, maxResults: 5,
  }), /重新连接/u, "not a bare 401 for the rest of the hour");
  assert.equal((await service.list())[0]!.needsReconnect, true);
  tokenAnswer = works;
});

test("another client ID asks for a new sign-in: the old access belongs to the old client", async () => {
  const service = open();
  await service.saveClient("outlook", { clientId: MICROSOFT_ID });
  const { id } = await service.connect("outlook");
  await service.saveClient("outlook", { clientId: MICROSOFT_ID.replace("1111", "9999") });
  assert.equal((await service.list())[0]!.needsReconnect, true);
  calls = [];
  await assert.rejects((await service.get(id)).accessToken(), /重新连接/u);
  assert.deepEqual(calls, [], "the old token is not sent with the new client");
});

test("the client of a connected mailbox cannot be removed; after disconnecting it can", async () => {
  const service = open("remove-client");
  await service.saveClient("outlook", { clientId: MICROSOFT_ID });
  const { id } = await service.connect("outlook");
  await assert.rejects(service.removeClient("outlook"), /先断开/u);
  await service.disconnect(id);
  await service.removeClient("outlook");
  assert.equal((await open("remove-client").providers())[1]!.configured, false);
});

test("clearing local data forgets the client as well and contacts nobody", async () => {
  const service = open("clear-client");
  await service.saveClient("gmail", { clientId: GOOGLE_ID, clientSecret: GOOGLE_SECRET });
  await service.connect("gmail");
  calls = [];
  await service.clearAll();
  assert.equal((await service.providers())[0]!.configured, false);
  assert.equal((await open("clear-client").providers())[0]!.configured, false);
  assert.deepEqual(calls, []);
});

test("a sign-in the user gives up can be cancelled, and the next one works", async () => {
  const service = open();
  await service.saveClient("outlook", { clientId: MICROSOFT_ID });
  let opened!: () => void;
  const waiting = new Promise<void>((resolve) => { opened = resolve; });
  browser = async () => { opened(); };
  const abandoned = service.connect("outlook");
  const refused = assert.rejects(abandoned, /已取消/u);
  await waiting;
  service.cancelConnect();
  await refused;
  browser = signIn();
  assert.equal((await service.connect("outlook")).accountEmail, "me@example.com");
});

test("sign-in failures say what to do", async () => {
  const service = open();
  await service.saveClient("gmail", { clientId: GOOGLE_ID, clientSecret: GOOGLE_SECRET });
  const refuse = (error: string, description = "") => () =>
    Response.json({ error, error_description: description }, { status: 400 });
  const works = tokenAnswer;
  tokenAnswer = refuse("invalid_client", "Unauthorized");
  await assert.rejects(service.connect("gmail"), /客户端 ID 或客户端密钥/u);
  tokenAnswer = works;
  browser = signIn({ error: "access_denied" });
  await assert.rejects(service.connect("gmail"), /测试用户/u);
  browser = signIn();
  profileAnswer = () => Response.json({ error: { status: "PERMISSION_DENIED",
    message: "Gmail API has not been used in project 1 before or it is disabled." } }, { status: 403 });
  await assert.rejects(service.connect("gmail"), /启用 Gmail API/u);
  tokenAnswer = () => Response.json({ access_token: "at", refresh_token: "rt", expires_in: 60, scope: "openid" });
  await assert.rejects(service.connect("gmail"), /读取邮件的权限/u);
  assert.deepEqual(await service.list(), []);
});

test("environment variables stay the default and a saved client wins over them", async () => {
  process.env.COOLTO_MICROSOFT_OAUTH_CLIENT_ID = MICROSOFT_ID;
  try {
    const service = open();
    assert.deepEqual([(await service.providers())[1]!.source, (await service.providers())[1]!.configured], ["environment", true]);
    const other = MICROSOFT_ID.replace("1111", "9999");
    await service.saveClient("outlook", { clientId: other });
    assert.deepEqual([(await service.providers())[1]!.source, (await service.providers())[1]!.clientId], ["saved", other]);
    await service.removeClient("outlook");
    assert.equal((await service.providers())[1]!.source, "environment");
  } finally { delete process.env.COOLTO_MICROSOFT_OAUTH_CLIENT_ID; }
});
