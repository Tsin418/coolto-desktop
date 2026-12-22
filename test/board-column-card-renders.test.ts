import assert from "node:assert/strict";
import test from "node:test";
import { nextTick } from "vue";

import { APPLICATION_DRAG_TYPE } from "../src/desktop/renderer/src/tracker/application-board.js";
import { loadComponent, mountSfc, registerSfc, stubs } from "./support/tracker-sfc.js";

registerSfc(["ApplicationBoardColumn"]);

/** A card renders again when a list it was given is another one, so hundreds did for each step of a drag. */
test("dragging over a column gives its cards nothing new to render", async () => {
  const applications = ["a", "b", "c"].map((id) => ({ id }));
  const interviews = [{ id: "1", applicationId: "b" }, { id: "2", applicationId: "a" }, { id: "3", applicationId: "b" }];
  const mounted = mountSfc(await loadComponent("ApplicationBoardColumn"), {
    title: "已投递", description: "", applications, interviews, reminders: [{ id: "4", applicationId: "c" }],
  });
  const cards = () => stubs("ApplicationCard").map((card) => [card.interviews, card.reminders] as Array<Array<{ id: string }>>);
  const before = cards();
  assert.deepEqual(before.map((lists) => lists.map((list) => list.map((item) => item.id))),
    [[["2"], []], [["1", "3"], []], [[], ["4"]]]);

  const column = mounted.root.byClass("tracker-column")[0]!;
  column.props.onDragover({ preventDefault() {}, dataTransfer: { types: [APPLICATION_DRAG_TYPE] } });
  await nextTick();
  assert.match(column.props.class, /drop-target/u, "the column was rendered again");
  cards().forEach((lists, card) => lists.forEach((list, kind) => assert.equal(list, before[card]![kind])));
});

/** All of 400 cards at once meant 13,000 page nodes, drawn again after every move. */
test("a long column shows its first cards, and the next ones while scrolling or with the button", async () => {
  const applications = Array.from({ length: 100 }, (_, index) => ({ id: `app-${index}` }));
  const mounted = mountSfc(await loadComponent("ApplicationBoardColumn"), {
    title: "已归档", description: "", applications, interviews: [], reminders: [],
  });
  const shown = () => stubs("ApplicationCard").map((card) => card.application.id as string)
    .filter((id) => id.startsWith("app-"));
  const list = mounted.root.byClass("tracker-column-list")[0]!;
  const button = () => mounted.root.byClass("tracker-column-more")[0];
  assert.deepEqual(shown(), applications.slice(0, 30).map((item) => item.id));
  assert.equal(mounted.root.byTag("b")[0]!.text, "100", "the number above still counts all of them");
  assert.match(button()!.text, /70/u);

  list.props.onScrollPassive({ currentTarget: { scrollTop: 0, clientHeight: 600, scrollHeight: 3300 } });
  await nextTick();
  assert.equal(shown().length, 30, "nothing more while the end is far away");
  list.props.onScrollPassive({ currentTarget: { scrollTop: 2500, clientHeight: 600, scrollHeight: 3300 } });
  await nextTick();
  assert.equal(shown().length, 60);
  for (const expected of [90, 100]) {
    button()!.props.onClick();
    await nextTick();
    assert.equal(shown().length, expected);
  }
  assert.equal(button(), undefined);
});
