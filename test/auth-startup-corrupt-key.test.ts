import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

// A sync key that no longer decrypts (DPAPI master key changed on Windows, Keychain
// item replaced on macOS) fails startup. A renderer reload used to get the cached user
// back and open a workspace whose every service call failed.
const userData = await mkdtemp(join(tmpdir(), "coolto-auth-corrupt-"));
process.chdir(userData); // so loadLocalEnv() finds no developer .env file
(globalThis as Record<string, unknown>).__cooltoAuthCorruptStub = {
  app: { getPath: () => userData, isPackaged: false, getVersion: () => "0.0.0" },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      if (!text.startsWith("enc:")) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      return text.slice(4);
    },
  },
  dialog: {},
};
const stubSource = ["app", "safeStorage", "dialog"]
  .map((name) => `export const ${name} = globalThis.__cooltoAuthCorruptStub.${name};`).join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { DesktopAuthService } = await import("../src/desktop/main/auth-service.js");

after(async () => {
  process.chdir(tmpdir());
  await rm(userData, { recursive: true, force: true, maxRetries: 5 });
});

test("a failed sync start leaves no signed-in user for a reload to reuse", async () => {
  const first = new DesktopAuthService();
  assert.ok(await first.restore());
  await first.dispose();
  const syncRoot = join(userData, "sync");
  const [scope] = await readdir(syncRoot);
  await writeFile(join(syncRoot, scope!, "payload-key.coolto"), "garbage");

  const auth = new DesktopAuthService();
  await assert.rejects(auth.restore(), /decrypting/);
  await assert.rejects(auth.restore(), /decrypting/);
  await auth.dispose();
});
