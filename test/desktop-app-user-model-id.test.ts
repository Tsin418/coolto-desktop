import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { APP_USER_MODEL_ID, appUserModelId, LOCAL_PACKAGE_NAME } from "../src/desktop/main/app-identity.js";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("packaged Windows AppUserModelID matches the installer's shortcut AUMID", async () => {
  const builder = await read("electron-builder.yml");
  assert.equal(builder.match(/^appId:\s*(\S+)\s*$/mu)?.[1], APP_USER_MODEL_ID);
  const main = await read("src/desktop/main/index.ts");
  assert.match(
    main,
    /process\.platform === "win32" && app\.isPackaged\) app\.setAppUserModelId\(appUserModelId\(app\)\)/u,
  );
  assert.equal(appUserModelId({ getName: () => "coolto-local-agent" }), APP_USER_MODEL_ID);
  assert.notEqual(appUserModelId({ getName: () => LOCAL_PACKAGE_NAME }), APP_USER_MODEL_ID);
});
