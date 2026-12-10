import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

// This desktop build never talks to a Coolto server. Declining privacy and accepting
// it again used to restart the sync worker with the network turned on.
const userData = await mkdtemp(join(tmpdir(), "coolto-auth-resume-"));
process.chdir(userData); // so loadLocalEnv() finds no developer .env file
(globalThis as Record<string, unknown>).__cooltoAuthResumeStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoAuthResumeStub; export const app = stub.app; export const safeStorage = stub.safeStorage; export default stub;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const fetched: string[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  fetched.push(String(input instanceof Request ? input.url : input));
  throw new TypeError("fetch failed");
}) as typeof fetch;

const { DesktopAuthService } = await import("../src/desktop/main/auth-service.js");

after(async () => {
  process.chdir(tmpdir());
  await rm(userData, { recursive: true, force: true, maxRetries: 5 });
});

test("accepting privacy again after declining keeps sync offline", async () => {
  const auth = new DesktopAuthService();
  await auth.restore();
  assert.equal(auth.privacy.isCloudBusinessAllowed, true);
  await auth.privacy.decline();
  await auth.dispose();
  await auth.privacy.accept();
  await auth.resumeAfterPrivacy();
  await auth.waitForInitialSync();
  await auth.dispose();
  assert.deepEqual(fetched, []);
});
