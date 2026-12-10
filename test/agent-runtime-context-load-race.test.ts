import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// The Agent task scheduler can wake a conversation while the user sends in it right
// after launch. Both first loads must share one context; otherwise the slower load
// replaces the cached transcript and the next send saves over the earlier exchange.
const userData = await mkdtemp(join(tmpdir(), "coolto-context-load-race-"));
(globalThis as Record<string, unknown>).__cooltoContextLoadRaceStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoContextLoadRaceStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ConversationStore } = await import("../src/desktop/main/conversation-store.js");
const { AgentRuntimeContextStore } = await import("../src/desktop/main/agent-runtime-context-loader.js");
const { ConversationRunGate } = await import("../src/desktop/main/conversation-run-gate.js");
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

type Message = { role: string; content: string | Array<{ type: string; text: string }>; timestamp: number };
interface LoadStep { delay: number; fail?: boolean }
interface FakeAgent { messages: Message[]; replaceMessages(messages: Message[]): void; getMessages(): Message[] }

const text = (message: Message) =>
  typeof message.content === "string" ? message.content : message.content.map((part) => part.text).join("");

function harness(plan: LoadStep[]) {
  const created: object[] = [];
  const contextFactory = {
    create: () => {
      const step = plan[created.length] ?? { delay: 0 };
      const agent: FakeAgent = {
        messages: [],
        replaceMessages(messages) { this.messages = structuredClone(messages); },
        getMessages() { return this.messages; },
      };
      const context = {
        agent, workspaceStore: { latest: () => undefined }, artifactIdByCandidate: new Map(),
        scopeTools: async () => undefined,
        refreshProfilePreferenceContext: async () => {
          await sleep(step.delay);
          if (step.fail) throw new Error("profile refresh failed");
        },
      };
      created.push(context);
      return context;
    },
  };
  const store = new ConversationStore("https://api.example", "owner-a");
  const contexts = new AgentRuntimeContextStore({ contextFactory: contextFactory as never, store, resumeDrafts: {} as never });
  return { store, contexts, created };
}

test("concurrent first loads share one context and the next send keeps the earlier exchange", async () => {
  // The first load would finish first; the second (e.g. a slower profile refresh) later.
  const { store, contexts, created } = harness([{ delay: 10 }, { delay: 60 }]);
  const gate = new ConversationRunGate();
  const { id } = await store.create();
  const used: object[] = [];
  // Same order as DesktopAgentRuntime.prompt: load -> scopeTools -> runGate.begin -> run -> save.
  async function prompt(input: string) {
    const context = await contexts.load(id);
    used.push(context);
    await context.scopeTools();
    gate.begin(id);
    try {
      const agent = context.agent as unknown as FakeAgent;
      agent.messages.push({ role: "user", content: input, timestamp: Date.now() },
        { role: "assistant", content: [{ type: "text", text: `reply to ${input}` }], timestamp: Date.now() + 1 });
      await sleep(80);
      await store.saveMessages(id, agent.getMessages() as never);
    } finally { gate.finish(id); }
  }
  const results = await Promise.allSettled([prompt("task wake"), prompt("user message")]);
  assert.deepEqual(results.map((result) => result.status), ["fulfilled", "rejected"]);
  assert.equal(created.length, 1);
  assert.equal(used[0], used[1]);
  assert.equal(contexts.get(id), used[0]);
  await prompt("next user message");
  assert.deepEqual((await store.loadMessages(id)).map((message) => text(message as Message)),
    ["task wake", "reply to task wake", "next user message", "reply to next user message"]);
});

test("a failed load fails every waiting caller once and a retry builds a fresh context", async () => {
  const { store, contexts, created } = harness([{ delay: 20, fail: true }, { delay: 0 }]);
  const { id } = await store.create();
  const results = await Promise.allSettled([contexts.load(id), contexts.load(id)]);
  assert.deepEqual(results.map((result) => result.status), ["rejected", "rejected"]);
  assert.equal(created.length, 1);
  assert.equal(contexts.get(id), undefined);
  const retried = await contexts.load(id);
  assert.equal(retried, created[1]);
  assert.equal(contexts.get(id), retried);
  assert.equal(await contexts.load(id), retried);
});

test("clearing the cache drops a pending load so it cannot repopulate the cache", async () => {
  const { store, contexts, created } = harness([{ delay: 40 }, { delay: 0 }, { delay: 40 }, { delay: 0 }]);
  const { id } = await store.create();
  const cleared = assert.rejects(contexts.load(id), /重置/u);
  await sleep(5);
  contexts.clear();
  await cleared;
  assert.equal(contexts.get(id), undefined);
  const reloaded = await contexts.load(id);
  assert.equal(reloaded, created[1]);
  assert.equal(contexts.get(id), reloaded);

  // Clearing one conversation while a newer load for it is already cached.
  const other = (await store.create()).id;
  const stale = assert.rejects(contexts.load(other), /重置/u);
  await sleep(5);
  contexts.clear(other);
  const fresh = await contexts.load(other);
  await stale;
  assert.equal(fresh, created[3]);
  assert.equal(contexts.get(other), fresh);
  assert.equal(contexts.get(id), reloaded);
});
