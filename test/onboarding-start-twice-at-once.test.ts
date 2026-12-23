import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import type { ConversationDetail, OnboardingStatus } from "../src/desktop/shared/types.js";
import {
  OnboardingService,
  type OnboardingConversationStore,
  type OnboardingStateRepository,
} from "../src/desktop/main/onboarding/onboarding-service.js";

// A page that reloads during its first start asks for the tour a second time while the first
// answer is still being worked out. Both must end in the same conversation: skipping the tour
// empties only the one the tour knows.
class SlowState implements OnboardingStateRepository {
  value: OnboardingStatus | undefined;
  async read(): Promise<OnboardingStatus | undefined> {
    await tick();
    return this.value ? structuredClone(this.value) : undefined;
  }
  async write(status: OnboardingStatus): Promise<void> {
    await tick();
    this.value = structuredClone(status);
  }
}

class SlowConversations implements OnboardingConversationStore {
  all = new Map<string, { detail: ConversationDetail; messages: AgentMessage[] }>();
  #entry(id: string) {
    const entry = this.all.get(id);
    if (!entry) throw new Error("missing");
    return entry;
  }
  async list(): Promise<ConversationDetail[]> {
    await tick();
    return [...this.all.values()].map(({ detail }) => structuredClone(detail));
  }
  async create(): Promise<ConversationDetail> {
    await tick();
    const now = new Date().toISOString();
    const detail: ConversationDetail = {
      id: `019fb000-0000-7000-8000-00000000000${this.all.size + 1}`,
      title: "新对话", createdAt: now, updatedAt: now, messageCount: 0,
      messages: [], resumeArtifacts: [], experienceImportArtifacts: [],
    };
    this.all.set(detail.id, { detail, messages: [] });
    return structuredClone(detail);
  }
  async get(id: string): Promise<ConversationDetail> {
    await tick();
    return structuredClone(this.#entry(id).detail);
  }
  async loadMessages(id: string): Promise<AgentMessage[]> {
    await tick();
    return structuredClone(this.#entry(id).messages);
  }
  async saveMessages(id: string, messages: AgentMessage[]): Promise<ConversationDetail> {
    await tick();
    const entry = this.#entry(id);
    entry.messages = structuredClone(messages);
    entry.detail.messageCount = messages.length;
    return structuredClone(entry.detail);
  }
  async rename(id: string, title: string): Promise<void> {
    await tick();
    this.#entry(id).detail.title = title;
  }
}

for (const ticksApart of [0, 1, 2, 3, 5, 8]) {
  test(`a second start ${ticksApart} ticks into the first one uses the same conversation`, async () => {
    const conversations = new SlowConversations();
    const service = new OnboardingService(new SlowState(), conversations);

    const first = service.start("en-US");
    for (let index = 0; index < ticksApart; index += 1) await tick();
    const [one, two] = await Promise.all([first, service.start("zh-CN")]);

    assert.equal(conversations.all.size, 1);
    assert.equal(one.conversation?.id, two.conversation?.id);

    await service.skip();
    const withMessages = [...conversations.all.values()].filter(({ detail }) => detail.messageCount > 0);
    assert.deepEqual(withMessages.map(({ detail }) => detail.title), [], "nothing of the tour is left in the history");
  });
}

test("a skip asked for while the tour is still starting leaves no conversation of the tour", async () => {
  const conversations = new SlowConversations();
  const service = new OnboardingService(new SlowState(), conversations);

  const starting = service.start("zh-CN");
  await tick();
  await Promise.all([starting, service.skip()]);

  assert.equal((await service.status()).state, "completed");
  assert.deepEqual([...conversations.all.values()].filter(({ detail }) => detail.messageCount > 0), []);
});
