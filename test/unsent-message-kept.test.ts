import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["Composer"]);

async function box(props: Record<string, unknown> = {}) {
  const sent: string[] = [];
  const { root, unmount } = mountSfc(await loadComponent("Composer"), { onSend: (text: string) => sent.push(text), ...props });
  await settle();
  const area = () => root.byTag("textarea")[0]!;
  return { sent, unmount, value: () => area().props.modelValue ?? area().value,
    type: async (text: string) => { area().props["onUpdate:modelValue"](text); await settle(); },
    enter: async () => { area().props.onKeydown({ key: "Enter", preventDefault() {} }); await settle(); } };
}

// Looking something up in the tracker emptied the message that was being written.
test("a message that is being written is still there after a visit to another page", async () => {
  const first = await box();
  await first.type("请帮我准备周三的面试，重点是");
  first.unmount();
  const second = await box();
  assert.equal(second.value(), "请帮我准备周三的面试，重点是");
  await second.enter();
  assert.equal(second.sent.length, 1);
  second.unmount();
  const third = await box();
  assert.equal(third.value(), "", "a message that was sent does not come back");
  await third.type("写了一半");
  third.unmount();
  const tour = await box({ guided: true });
  assert.equal(tour.value(), "", "the tour types its own text");
  tour.unmount();
  assert.equal((await box()).value(), "写了一半", "and does not lose the user's");
});
