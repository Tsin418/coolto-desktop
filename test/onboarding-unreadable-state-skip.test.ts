import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

// Onboarding covers the whole workspace while its state cannot be read, and offers "skip" and
// "retry". A state file emptied by a power cut failed both on every launch: "skip" read the
// file it was about to replace.
const userData = await mkdtemp(join(tmpdir(), "coolto-onboarding-state-"));
let encryptionAvailable = true;
(globalThis as Record<string, unknown>).__cooltoOnboardingStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => encryptionAvailable,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      if (!text.startsWith("enc:")) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      return text.slice(4);
    },
  },
};
const stubSource = ["app", "safeStorage"]
  .map((name) => `export const ${name} = globalThis.__cooltoOnboardingStub.${name};`).join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronOnboardingStateRepository } = await import("../src/desktop/main/onboarding/electron-onboarding-state.js");
const { OnboardingService } = await import("../src/desktop/main/onboarding/onboarding-service.js");
const { registerOnboardingIpc } = await import("../src/desktop/main/onboarding/onboarding-ipc.js");

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const API = "local://desktop";

function conversations() {
  const messages = new Map<string, unknown[]>();
  let next = 0;
  const detail = (id: string) => ({ id, title: "t", messages: messages.get(id) ?? [] });
  return {
    list: async () => [],
    create: async () => { const id = `c${next += 1}`; messages.set(id, []); return detail(id) as never; },
    get: async (id: string) => detail(id) as never,
    loadMessages: async (id: string) => (messages.get(id) ?? []) as never,
    saveMessages: async (id: string, value: unknown[]) => { messages.set(id, value); return detail(id) as never; },
    rename: async () => undefined,
  };
}

function ipc(owner: string, cleanup: () => Promise<void> = async () => undefined) {
  const handlers = new Map<string, (...args: unknown[]) => Promise<{ status: { state: string } }>>();
  registerOnboardingIpc({ handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    async () => ({
      onboarding: new OnboardingService(new ElectronOnboardingStateRepository(API, owner), conversations()),
      onboardingBrowser: { cleanup },
    }) as never);
  return (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);
}

async function startedTour(owner: string): Promise<string> {
  const before = new Set(await readdir(join(userData, "onboarding")).catch(() => []));
  await ipc(owner)("onboarding:start", "zh-CN");
  const name = (await readdir(join(userData, "onboarding"))).find((entry) => !before.has(entry));
  return join(userData, "onboarding", name!);
}

test("skip leaves onboarding for good when its state file is unreadable", async () => {
  for (const [owner, damage] of [
    ["owner-empty", async (file: string) => writeFile(file, "")],
    ["owner-zero-filled", async (file: string) => writeFile(file, Buffer.alloc((await stat(file)).size))],
    ["owner-truncated", async (file: string) => writeFile(file, "enc:{\"scopeDigest\":")],
  ] as const) {
    await damage(await startedTour(owner));
    const result = await ipc(owner)("onboarding:skip");
    assert.equal(result.status.state, "completed", owner);
    // The next launch reads the replaced file and opens the workspace.
    const status = await ipc(owner)("onboarding:status") as unknown as { state: string };
    assert.equal(status.state, "completed", owner);
  }
});

test("the unreadable state is explained, with the way out, instead of a raw decryption error", async () => {
  const file = await startedTour("owner-message");
  await writeFile(file, "");
  await assert.rejects(ipc("owner-message")("onboarding:status"), (error: Error) => {
    assert.match(error.message, /首次体验进度.*跳过引导/u);
    assert.doesNotMatch(error.message, /decrypt|safeStorage|JSON/iu);
    return true;
  });
});

test("a demo file another program holds does not keep the user in onboarding", async () => {
  await startedTour("owner-cleanup");
  const locked = async () => { throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }); };
  const result = await ipc("owner-cleanup", locked)("onboarding:skip");
  assert.equal(result.status.state, "completed");
});

test("secure storage that is unavailable is still reported as such", async () => {
  await startedTour("owner-keychain");
  encryptionAvailable = false;
  try {
    await assert.rejects(ipc("owner-keychain")("onboarding:status"), /系统安全存储不可用/u);
  } finally { encryptionAvailable = true; }
});
