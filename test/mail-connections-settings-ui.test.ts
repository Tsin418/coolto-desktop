import assert from "node:assert/strict";
import test from "node:test";

import type { MailConnectionView, MailProviderView } from "../src/desktop/shared/types.js";
import { loadComponent, mountSfc, registerSfc, settle, stub } from "./support/tracker-sfc.js";

registerSfc(["MailConnectionsSettings", "MailProviderRow", "MailClientForm"]);

function setup(state: { providers: MailProviderView[]; connections?: MailConnectionView[]; revoked?: boolean }) {
  const calls: string[] = [];
  let finish: ((error?: Error) => void) | undefined;
  const api = {
    shell: { openExternal: async (url: string) => { calls.push(`open ${url}`); } },
    mailConnections: {
      providers: async () => state.providers,
      list: async () => state.connections ?? [],
      connect: (provider: string) => {
        calls.push(`connect ${provider}`);
        return new Promise((resolve, reject) => {
          finish = (error) => {
            if (error) return reject(error);
            state.connections = [connection()];
            resolve(state.connections[0]);
          };
        });
      },
      cancelConnect: async () => { calls.push("cancel"); finish?.(new Error("已取消登录邮箱")); },
      disconnect: async (id: string) => {
        calls.push(`disconnect ${id}`);
        state.connections = [];
        return { provider: "gmail", accessRevoked: state.revoked ?? true };
      },
      saveClient: async (provider: string, input: unknown) => {
        calls.push(`save ${provider} ${JSON.stringify(input)}`);
        state.providers = [gmail("saved"), outlook()];
      },
      removeClient: async (provider: string) => { calls.push(`remove ${provider}`); },
    },
  };
  return { api, calls, finish: (error?: Error) => finish?.(error) };
}
const gmail = (source: MailProviderView["source"]): MailProviderView => ({
  provider: "gmail", configured: source !== "none", requiredReadScope: "gmail.readonly", sendPermissionRequested: false,
  source, clientId: source === "none" ? null : "1.apps.googleusercontent.com", hasClientSecret: source !== "none",
});
const outlook = (): MailProviderView => ({
  provider: "outlook", configured: false, requiredReadScope: "Mail.Read", sendPermissionRequested: false,
  source: "none", clientId: null, hasClientSecret: false,
});
const connection = (over: Partial<MailConnectionView> = {}): MailConnectionView => ({
  id: "gmail-1", provider: "gmail", accountEmail: "me@example.com", scopes: [], connectedAt: "2026-12-22T00:00:00Z", ...over,
});
async function show(value: ReturnType<typeof setup>) {
  const { root } = mountSfc(await loadComponent("MailConnectionsSettings"), { api: value.api, conversationId: "c" });
  await settle();
  const buttons = () => root.byTag("button").map((node) => node.text.trim());
  const press = async (label: string) => {
    const button = root.byTag("button").find((node) => node.text.trim() === label);
    assert.ok(button, `no button "${label}" in ${buttons().join(" | ")}`);
    await button.props.onClick?.({ preventDefault() {}, stopPropagation() {} });
    await settle();
  };
  return { root, buttons, press };
}

test("a mailbox without a client ID offers the setup, not a connect button that can only fail", async () => {
  // Gmail was set up before, so the section is there; Outlook never was.
  const value = setup({ providers: [gmail("none"), { ...outlook(), source: "saved", configured: true }] });
  const { root, buttons, press } = await show(value);
  assert.deepEqual(buttons(), ["填写客户端 ID", "连接 Outlook", "更改客户端"]);
  await press("填写客户端 ID");
  assert.match(root.text, /启用 Gmail API/u);
  assert.match(root.text, /7 天后失效/u, "the limits are stated next to the steps");
  await press("打开 Gmail API");
  assert.deepEqual(value.calls, ["open https://console.cloud.google.com/apis/library/gmail.googleapis.com"]);
  const [id, secret] = root.byTag("input");
  id!.type(" 1.apps.googleusercontent.com ");
  secret!.type("test-secret");
  assert.equal(secret!.props.type, "password");
  await root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} });
  await settle();
  assert.equal(value.calls.at(-1),
    'save gmail {"clientId":"1.apps.googleusercontent.com","clientSecret":"test-secret"}');
  assert.deepEqual(buttons(), ["连接 Gmail", "更改客户端", "填写客户端 ID"]);
  assert.doesNotMatch(root.text, /test-secret/u);
});

test("a sign-in can be canceled, and a refusal says why", async () => {
  const value = setup({ providers: [gmail("saved"), outlook()] });
  const { root, buttons, press } = await show(value);
  await press("连接 Gmail");
  assert.match(root.text, /请在浏览器中登录邮箱/u);
  await press("取消");
  assert.deepEqual(value.calls, ["connect gmail", "cancel"]);
  assert.equal(root.byClass("form-error").length, 0, "the user canceled: nothing went wrong");
  await press("连接 Gmail");
  value.finish(new Error("Error invoking remote method 'mail-connections:connect': Error: 登录没有获得同意。工作或学校账户可能需要管理员批准"));
  await settle();
  assert.equal(root.byClass("form-error")[0]!.text, "登录没有获得同意。工作或学校账户可能需要管理员批准");
  await press("连接 Gmail");
  value.finish();
  await settle();
  assert.match(root.text, /me@example\.com/u);
  assert.deepEqual(buttons(), ["断开", "填写客户端 ID"]);
});

test("disconnecting asks once more and says whether the provider ended the access", async () => {
  const value = setup({ providers: [gmail("saved"), outlook()], connections: [connection()], revoked: false });
  const { root, press } = await show(value);
  await press("断开");
  assert.deepEqual(value.calls, []);
  await press("再次确认断开");
  assert.deepEqual(value.calls, ["disconnect gmail-1"]);
  assert.match(root.text, /Google 那边的记录请在应用权限页面移除/u);
  await press("打开 Google 应用权限页面");
  assert.equal(value.calls.at(-1), "open https://myaccount.google.com/permissions");
});

test("an expired connection offers to reconnect", async () => {
  const value = setup({ providers: [gmail("saved"), outlook()], connections: [connection({ needsReconnect: true })] });
  const { root, buttons } = await show(value);
  assert.match(root.text, /me@example\.com · 连接已失效/u);
  assert.deepEqual(buttons(), ["重新连接 Gmail", "断开", "填写客户端 ID"]);
});

test("who never connected Gmail or Outlook is not asked for a client ID", async () => {
  const { root, buttons } = await show(setup({ providers: [gmail("none"), outlook()] }));
  assert.deepEqual(buttons(), []);
  assert.doesNotMatch(root.text, /客户端 ID|直接连接 Gmail 或 Outlook/u);
  // In the place of the periodic check: what finds notices without it.
  assert.match(root.text, /授权码连接邮箱/u);
  assert.doesNotMatch(root.text, /定期检查收件箱|按间隔/u);
});

test("pasting a notice comes first; reading a mailbox is the advanced way", async () => {
  const advanced = (root: { byTag(tag: string): { props: Record<string, unknown>; text: string }[] }) => root.byTag("details")[0]!;
  const { root } = await show(setup({ providers: [gmail("saved"), outlook()] }));
  assert.match(root.text, /邮件、短信、微信消息都可以/u);
  assert.equal(advanced(root).props.open, false);
  assert.match(advanced(root).text, /直接连接 Gmail 或 Outlook/u);
  assert.doesNotMatch(advanced(root).text, /粘贴通知，或拖入邮件文件/u);

  const connected = await show(setup({ providers: [gmail("saved"), outlook()], connections: [connection()] }));
  assert.equal(advanced(connected.root).props.open, true, "a connected mailbox stays in view");
  await connected.press("断开");
  await connected.press("再次确认断开");
  assert.equal(advanced(connected.root).props.open, true, "and so does the answer to disconnecting it");
});
