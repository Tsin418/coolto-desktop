import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

import { mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["MaterialLibraryHeader"]);
(globalThis as any).window ??= { coolto: {} };
const { default: MaterialLibraryHeader } = await import(pathToFileURL(
  `${process.cwd()}/src/desktop/renderer/src/material/MaterialLibraryHeader.vue`,
).href);

// The menu stayed open over the page after a choice, and the next click on it only closed it.
test("the backup menu closes once something was chosen", async () => {
  const chosen: string[] = [];
  const { root, unmount } = mountSfc(MaterialLibraryHeader, {
    query: "", status: "", loading: false, busy: false, apiReady: true,
    onExportPackage: () => chosen.push("export"), onRestorePackage: () => chosen.push("restore"),
  });
  const trigger = () => root.byTag("button").find((node) => node.props["aria-label"] === "更多材料操作")!;
  const items = () => root.byClass("material-more-menu").flatMap((menu) => menu.byTag("button"));
  assert.equal(items().length, 0);
  assert.equal(trigger().props["aria-expanded"], false);
  for (const [index, name] of ["restore", "export"].entries()) {
    trigger().props.onClick();
    await settle();
    assert.equal(trigger().props["aria-expanded"], true);
    items()[index]!.props.onClick();
    await settle();
    assert.equal(chosen.at(-1), name);
    assert.equal(items().length, 0, "the menu is closed");
  }
  unmount();
});
