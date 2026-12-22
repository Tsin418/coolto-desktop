import assert from "node:assert/strict";
import test from "node:test";

import { setHostLanguage } from "../src/desktop/main/host-language.js";
import type { ProfileSyncStore as Store } from "../src/desktop/main/profile/profile-sync-store.js";
import { noop, openStore } from "./support/tracker-real-store.js";

const { ProfileSyncStore } = await import("../src/desktop/main/profile/profile-sync-store.js");
const OWNER = "018f0000-0000-7000-8000-000000000001";

async function start(language: "zh-CN" | "en-US") {
  setHostLanguage(language);
  const store = await openStore();
  const profiles = new ProfileSyncStore(OWNER, store, noop);
  profiles.ensureLocalEmptyProfile();
  return { store, profiles };
}
const language = async (profiles: Store) => (await profiles.getUserProfile()).preferredLanguage;

// Started on an English system, switched to Chinese, and every resume was still written in English.
test("the resume language follows the interface until something is saved in the profile", async (t) => {
  t.after(() => setHostLanguage("zh-CN"));
  const { store, profiles } = await start("en-US");
  assert.equal(await language(profiles), "en-US");
  setHostLanguage("zh-CN");
  assert.equal(await language(profiles), "zh-CN");
  assert.equal((await profiles.getProfileContext()).profile.preferredLanguage, "zh-CN");
  assert.equal((await profiles.getProfileView()).preferredLanguage, "zh-CN");
  assert.equal(await language(new ProfileSyncStore(OWNER, store, noop)), "zh-CN", "after a restart");
});

test("a language the user saved stays, even when nothing else is filled in", async (t) => {
  t.after(() => setHostLanguage("zh-CN"));
  const { profiles } = await start("en-US");
  profiles.enqueueUpdate(profiles.currentEntity(), { ...await profiles.getUserProfile(), preferredLanguage: "en-US" });
  setHostLanguage("zh-CN");
  assert.equal(await language(profiles), "en-US");
});

test("a profile that has facts keeps the language it was saved with", async (t) => {
  t.after(() => setHostLanguage("zh-CN"));
  const { profiles } = await start("en-US");
  setHostLanguage("zh-CN");
  profiles.enqueueUpdate(profiles.currentEntity(), { ...await profiles.getUserProfile(), fullName: "林知夏" });
  setHostLanguage("en-US");
  assert.equal(await language(profiles), "zh-CN");
});
