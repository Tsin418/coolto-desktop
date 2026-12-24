import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { startPage, useStartPage } from "../src/desktop/renderer/src/app/use-start-page.js";
import type { AppView } from "../src/desktop/renderer/src/app/use-pages.js";

interface Facts {
  key?: boolean; address?: string; applications?: number; jds?: number;
  experiences?: number; resumes?: number; files?: number;
}
type StartApi = Parameters<typeof startPage>[0];

function api(facts: Facts): StartApi {
  const list = (count = 0) => Array.from({ length: count }, () => ({}));
  return {
    aiProvider: { get: async () => ({ hasApiKey: facts.key ?? true, baseUrl: facts.address ?? "https://api.example.com" }) },
    applications: {
      list: async () => ({ items: list(facts.applications) }),
      references: async () => ({ jds: list(facts.jds), resumes: [] }),
    },
    experiences: { search: async () => ({ items: list(facts.experiences) }) },
    library: { list: async () => list(facts.resumes) },
    deliveryResumeFiles: { list: async () => list(facts.files) },
  } as unknown as StartApi;
}

test("the app opens at the chat until a model is connected and something is saved", async () => {
  assert.equal(await startPage(api({})), "chat");
  assert.equal(await startPage(api({ key: false, jds: 3 })), "chat");
  for (const saved of [{ applications: 1 }, { jds: 1 }, { experiences: 1 }, { resumes: 1 }, { files: 1 }]) {
    assert.equal(await startPage(api(saved)), "today", JSON.stringify(saved));
  }
  // A model on this computer needs no key.
  assert.equal(await startPage(api({ key: false, address: "http://127.0.0.1:11434/v1", jds: 1 })), "today");
});

test("one list that cannot be read does not decide the start page", async () => {
  const broken = api({ jds: 1 });
  broken.library.list = async () => { throw new Error("unreadable"); };
  assert.equal(await startPage(broken), "today");
});

test("the window waits for the page, and a page opened meanwhile stays", async () => {
  const ready = ref(false);
  const view = ref<AppView>("chat");
  const choosing = useStartPage(ready, view, api({ jds: 1 }));
  ready.value = true;
  assert.equal(choosing.value, true, "the chat would show for a moment first");
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual([choosing.value, view.value], [false, "today"]);

  ready.value = false;
  view.value = "chat";
  ready.value = true;
  view.value = "tracker";
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual([choosing.value, view.value], [false, "tracker"]);
});

test("a card that waits for the user keeps the last chat on screen after a restart", async () => {
  const ready = ref(false);
  const view = ref<AppView>("chat");
  const choosing = useStartPage(ready, view, api({ jds: 1 }), () => true);
  ready.value = true;
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual([choosing.value, view.value], [false, "chat"]);
});
