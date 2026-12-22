import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";

import { createLocalDesktopUser, localCurrentUserReader } from "../src/local-desktop.js";
import type { ConversationAgentContext } from "../src/desktop/main/agent-runtime-context.js";
import { removeHarnessUserData } from "./support/desktop-agent-runtime-harness.js";

// Every resume, tailored or general, first asks who it is for. The desktop app asked the
// account server of the hosted edition, which this edition does not have, so no resume could
// be generated in the real app while every test with a stubbed reader passed.
const { AgentContextFactory } = await import("../src/desktop/main/agent-context-factory.js");
const user = createLocalDesktopUser("local-user-1", "local-device-1");

const anything: never = new Proxy(function noop() {} as never, {
  get: (_target, key) => key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : anything,
  apply: () => anything, construct: () => anything,
} as ProxyHandler<never>);

const experience = {
  id: "exp-1", category: "work", deletedAt: null, title: "后端开发工程师", organization: "示例公司", role: "工程师",
  startDate: "2022-07", endDate: "present", tags: [], status: "active", currentRevisionId: "rev-1",
  currentRevision: { id: "rev-1", experienceId: "exp-1", content: "负责订单服务，接口耗时下降 40%。" },
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
};
const profile = {
  fullName: "测试用户", contactEmail: "test@example.com", email: "test@example.com", phone: "13800000000",
  location: "上海", linkedinUrl: null, githubUrl: null, personalWebsite: null,
};

function openContext(): ConversationAgentContext {
  const own: Record<string, unknown> = {
    currentUser: localCurrentUserReader(user),
    profiles: { getUserProfile: async () => profile },
    experiences: {
      getExperience: async () => experience,
      searchExperiences: async () => ({ items: [], nextCursor: null }),
      listExperiences: async () => ({ items: [], nextCursor: null }),
    },
  };
  const deps = new Proxy({}, { get: (_target, key) => own[String(key)] ?? anything });
  return new AgentContextFactory(deps as never).create("conversation-1");
}

async function withoutNetwork<T>(run: () => Promise<T>): Promise<T> {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    throw new Error(`no request may be sent, got ${String(input)}`);
  }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = realFetch; }
}

after(removeHarnessUserData);

test("resume sources are collected for the local workspace without a network request", () =>
  withoutNetwork(async () => {
    const snapshot = await openContext().sourceBuilder.buildGeneral({
      experienceIds: ["exp-1"], template: { id: "template", version: "1" },
    } as never);
    assert.equal(snapshot.profile.userId, user.id);
    assert.equal(snapshot.experiences.length, 1);
  }));

test("the reader answers with the local workspace", async () => {
  assert.deepEqual(await localCurrentUserReader(user).getCurrentUser(), user);
});

test("the app gives the Agent the local reader, not the client of the hosted edition", async () => {
  const source = await readFile("src/desktop/main/create-user-services.ts", "utf8");
  const [, runtimeArguments] = source.split("new DesktopAgentRuntime(");
  assert.match(runtimeArguments!.trimStart(), /^localCurrentUserReader\(user\)/u);
});
