import assert from "node:assert/strict";
import test from "node:test";

import { registerMailConnectionIpc } from "../src/desktop/main/mail-connections/mail-connection-ipc.js";

test("the notice channels pass on only a text, one application and an id", async () => {
  const handlers = new Map<string, (event: unknown, value: unknown) => unknown>();
  const calls: unknown[] = [];
  const notices = {
    check: async (request: unknown) => { calls.push(request); }, save: async (id: unknown) => { calls.push(id); },
  };
  registerMailConnectionIpc({ handle: (name: string, handler: any) => handlers.set(name, handler) } as never,
    async () => ({ notices }) as never);
  const check = async (value: unknown) => handlers.get("mail-connections:check-notice")!({}, value);
  const save = async (value: unknown) => handlers.get("mail-connections:save-notice")!({}, value);

  await check({ text: "通知" });
  await check({ text: "通知", target: { applicationId: " a1 " } });
  await check({ text: "通知", target: { companyName: "星河科技", roleName: "" } });
  await save("u1");
  assert.deepEqual(calls, [
    { text: "通知" }, { text: "通知", target: { applicationId: "a1" } },
    { text: "通知", target: { companyName: "星河科技", roleName: "" } }, "u1",
  ]);

  for (const value of [
    undefined, "通知", { text: 1 }, { text: "长".repeat(200_001) }, { text: "通知", status: "offer" },
    { text: "通知", target: "a1" }, { text: "通知", target: { applicationId: "" } },
    { text: "通知", target: { companyName: "星河科技" } }, { text: "通知", target: { companyName: "长".repeat(201), roleName: "" } },
  ]) await assert.rejects(check(value), Error, JSON.stringify(value)?.slice(0, 60));
  await assert.rejects(save({ id: "u1" }));
  assert.equal(calls.length, 4);
});
