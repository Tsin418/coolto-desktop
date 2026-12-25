import assert from "node:assert/strict";
import test, { after } from "node:test";

import { removeHarnessUserData } from "./support/desktop-agent-runtime-harness.js";

const { electronSheetImportBatches } = await import("../src/desktop/main/application-library/electron-sheet-import-batches.js");
const { UserServicesResolver } = await import("../src/desktop/main/user-services.js");
after(removeHarnessUserData);

// The import does not wait for this list, so the last rows are still on their way when the user quits.
test("quitting right after an import waits until the list of its records is on the disk", async () => {
  const none = undefined as never;
  const services = new UserServicesResolver(none, none, none, none, none, none, none);
  const batches = electronSheetImportBatches("local://desktop", "quitting", () => true);
  await batches.list();
  const batchId = "00000000-0000-4000-8000-000000000001";
  const rows = ["a", "b", "c"].map((id) => ({ id, label: id, stamp: "s" }));
  void Promise.all(rows.map((item) => batches.record(batchId, item)));
  await new Promise((resolve) => setImmediate(resolve));
  await services.flushPending();
  const [batch] = await electronSheetImportBatches("local://desktop", "quitting", () => true).list();
  assert.deepEqual(batch?.items, rows);
});
