import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire, register } from "node:module";
import test from "node:test";

// A packaged app has no COOLTO_UPDATE_FEED_URL: electron-updater reads the feed from
// app-update.yml and lists file names relative to it. The macOS download, which the
// app does itself, needs the full address.
class FakeUpdater extends EventEmitter {
  public updateInfoAndProvider: unknown = null;
}
const updater = new FakeUpdater();
(globalThis as Record<string, unknown>).__cooltoFeedStub = { updater };
const electronUrl = `data:text/javascript,${encodeURIComponent("export const app = {};")}`;
const updaterUrl = `data:text/javascript,${encodeURIComponent("export default { autoUpdater: globalThis.__cooltoFeedStub.updater };")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(electronUrl)}, shortCircuit: true };
  if (specifier === "electron-updater") return { url: ${JSON.stringify(updaterUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { electronUpdaterDriver } = await import("../src/desktop/main/update/electron-updater-driver.js");
const { resolveUpdateUrl } = await import("../src/desktop/main/update/update-downloader.js");

const files = [{ url: "Coolto-0.2.0-universal-mac.zip", sha512: "hash", size: 10 }];

test("update files carry the address of the feed electron-updater found them in", () => {
  const { GenericProvider } = createRequire(import.meta.url)(
    "electron-updater/out/providers/GenericProvider.js",
  ) as { GenericProvider: new (config: object, updater: object, options: object) => unknown };
  const info = { version: "0.2.0", files };
  const provider = new GenericProvider(
    { provider: "generic", url: "https://updates.example/downloads/" }, { channel: null }, {},
  );
  const seen: unknown[] = [];
  electronUpdaterDriver.on("update-available", (value) => seen.push(value));

  updater.updateInfoAndProvider = { info, provider };
  updater.emit("update-available", info);
  assert.deepEqual(seen, [{
    version: "0.2.0",
    files: [{
      url: "https://updates.example/downloads/Coolto-0.2.0-universal-mac.zip", sha512: "hash", size: 10,
    }],
  }]);

  updater.updateInfoAndProvider = null;
  updater.emit("update-available", info);
  assert.deepEqual(seen[1], { version: "0.2.0", files }, "an explicit feed URL still resolves the name later");
});

test("a full address needs no configured feed", () => {
  const url = "https://updates.example/downloads/Coolto-0.2.0-universal-mac.zip";
  assert.equal(resolveUpdateUrl(url, ""), url);
  assert.throws(() => resolveUpdateUrl("Coolto-0.2.0.zip", ""), /更新源 URL 无效/u);
});
