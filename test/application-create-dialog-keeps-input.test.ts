import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["ApplicationCreateDialog", "ApplicationEditorFields"]);
const component = await loadComponent("ApplicationCreateDialog");

function open(props: Record<string, unknown> = {}) {
  let closed = 0;
  const mounted = mountSfc(component, {
    references: { jds: [], resumes: [] }, onClose: () => { closed += 1; }, ...props,
  });
  const backdrop = mounted.root.byClass("dialog-backdrop")[0]!;
  const beside = () => backdrop.props.onMousedown({ target: backdrop, currentTarget: backdrop });
  return { ...mounted, beside, closed: () => closed };
}

test("a click beside the application form closes it only while nothing was typed", async () => {
  const untouched = open();
  untouched.beside();
  assert.equal(untouched.closed(), 1);
  untouched.unmount();

  const typed = open();
  typed.root.byTag("input")[0]!.type("示例公司");
  await settle();
  typed.beside();
  assert.equal(typed.closed(), 0, "typed input was thrown away");
  typed.root.byClass("secondary-button")[0]!.props.onClick();
  assert.equal(typed.closed(), 1, "the cancel button still closes it");
  typed.unmount();
});

test("a click beside the form does not leave a save in progress", () => {
  const busy = open({ busy: true });
  busy.beside();
  assert.equal(busy.closed(), 0);
  busy.unmount();
});
