import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { LOCAL_PACKAGE_NAME, ownsCooltoLinks } from "../src/desktop/main/app-identity.js";

// Starting a packaged app registers it for coolto:// links of the whole user account. A package
// that is only tried out must not take them from the installed app.
function app(input: { isPackaged?: boolean; name?: string; switches?: string[] } = {}) {
  return {
    isPackaged: input.isPackaged ?? true,
    getName: () => input.name ?? "coolto-local-agent",
    commandLine: { hasSwitch: (name: string) => (input.switches ?? []).includes(name) },
  } as unknown as Electron.App;
}

test("only the installed app registers itself for coolto:// links", () => {
  assert.equal(ownsCooltoLinks(app()), true);
  assert.equal(ownsCooltoLinks(app({ isPackaged: false })), false);
  assert.equal(ownsCooltoLinks(app({ name: LOCAL_PACKAGE_NAME })), false);
  assert.equal(ownsCooltoLinks(app({ switches: ["user-data-dir"] })), false);
});

test("the local package carries the name the app knows, and never publishes", () => {
  const script = readFileSync("scripts/package-local.mjs", "utf8");
  assert.ok(script.includes(`"-c.extraMetadata.productName=${LOCAL_PACKAGE_NAME}"`));
  const { scripts, productName } = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>; productName?: string;
  };
  assert.equal(productName, undefined, "a product name here would move the profile of every installed Coolto");
  for (const [name, command] of Object.entries(scripts)) {
    if (/\belectron-builder\b/u.test(command) && name !== "package:linux") {
      assert.match(command, /--publish never/u, name);
    }
  }
});
