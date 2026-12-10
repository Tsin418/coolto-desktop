import assert from "node:assert/strict";
import { register } from "node:module";
import { join } from "node:path";
import test from "node:test";

import { syncScopeKey } from "../src/privacy/local-scope.js";

const stubUrl = `data:text/javascript,${encodeURIComponent("export const app = {};")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { accountLocalPaths } = await import("../src/desktop/main/privacy/local-account-cleanup.js");

test("account cleanup covers the owner's uploaded material repository", () => {
  const root = join("user-data");
  const apiBaseUrl = "local://desktop";
  const paths = accountLocalPaths(apiBaseUrl, "owner-1", root);
  const materials = paths.find((entry) => entry.rootName === "materials");
  // Must match MaterialFileRepository's root: userData/materials/<syncScopeKey>.
  assert.deepEqual(materials, {
    rootName: "materials",
    path: join(process.cwd(), root, "materials", syncScopeKey(apiBaseUrl, "owner-1")),
    kind: "directory",
  });
});
