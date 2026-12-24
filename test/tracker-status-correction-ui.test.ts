import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, loadComponent, mountSfc, registerSfc, settle, stub, stubs,
} from "./support/tracker-sfc.js";

registerSfc([
  "ApplicationTrackerView", "ApplicationTrackerStage", "ApplicationBoardColumn", "ApplicationCard",
  "ApplicationStatusMenu", "ApplicationStatusDialog", "ApplicationRecordPanel",
  "ApplicationTrackerDialogs", "ApplicationActionBar",
]);

let applications: any[] = [];
const transitions: any[] = [];
(globalThis as any).window = {
  coolto: {
    data: { onChanged: () => () => undefined },
    applications: {
      get: async (id: string) => applications.find((item) => item.id === id),
      list: async () => ({ items: [...applications], nextCursor: null }),
      references: async () => ({ jds: [], resumes: [], files: [] }),
      prepareTransition: async (input: any) => {
        transitions.push(input);
        return { id: "t" };
      },
      executeProposal: async () => {
        const last = transitions.at(-1);
        const next = {
          ...applications.find((item) => item.id === last.applicationId), status: last.transition.toStatus,
        };
        applications = applications.map((item) => item.id === next.id ? next : item);
        return next;
      },
    },
    tracker: {
      overview: async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [] }),
      syncIssues: async () => [],
    },
  },
};

async function board(t: TestContext, ...statuses: string[]) {
  applications = statuses.map((status, index) => applicationRecord(`app-${index}`, { status }));
  transitions.length = 0;
  const view = mountSfc(await loadComponent("ApplicationTrackerView"), {});
  t.after(() => view.unmount());
  await settle();
  const button = (text: string) => view.root.byTag("button").find((node) => node.text === text);
  // The column of saved jobs before them takes no cards and is a stub here.
  const column = (index: number) => view.root.byClass("tracker-column")[index]!;
  const drag = async (id: string, index: number) => {
    const data = new Map<string, string>();
    const event = () => ({
      preventDefault: () => undefined, currentTarget: null, relatedTarget: null,
      dataTransfer: {
        setData: (type: string, value: string) => data.set(type, value),
        getData: (type: string) => data.get(type) ?? "", types: [...data.keys()],
      },
    });
    const card = view.root.byClass("tracker-card")
      .find((node) => node.byTag("strong")[0]!.text === id)!;
    assert.ok(card.props.draggable, "the card can be picked up");
    card.props.onDragstart(event());
    column(index).props.onDragover(event());
    column(index).props.onDrop(event());
    await settle();
  };
  const submit = async () => {
    await view.root.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined });
    await settle();
  };
  return { ...view, button, drag, submit };
}

test("a final status set by mistake can be corrected, and history will say so", async (t) => {
  const view = await board(t, "rejected");
  await view.button("更正状态")!.props.onClick();
  await settle();
  const choice = stub("DialogSelect");
  assert.deepEqual(choice.options.map((item: any) => item.value).sort(),
    ["", "applied", "interviewing", "no_response", "offer", "screening"]);
  const save = view.button("确认更正");
  assert.ok(save?.props.disabled, "nothing is preselected for the user");
  choice["onUpdate:modelValue"]("interviewing");
  await settle();
  assert.match(view.root.text, /原来的状态仍保留在历史里/u);
  await view.submit();
  assert.deepEqual(transitions, [{
    applicationId: "app-0",
    transition: { toStatus: "interviewing", reason: null, correction: true },
  }]);
  assert.equal(applications[0].status, "interviewing");
  assert.equal(stubs("DialogSelect").length, 0, "the dialog is closed");
});

test("the menu of an open application offers the next steps and the correction", async (t) => {
  const view = await board(t, "interviewing");
  await view.button("推进状态")!.props.onClick();
  await settle();
  assert.ok(view.button("转为 Offer"));
  await view.button("更正状态…")!.props.onClick();
  await settle();
  assert.deepEqual(stub("DialogSelect").options.map((item: any) => item.value),
    ["", "applied", "screening"]);
});

test("a card dropped on a later column is saved at once and can be taken back", async (t) => {
  const view = await board(t, "applied");
  await view.drag("app-0", 2);
  assert.deepEqual(transitions.map((item) => item.transition), [{ toStatus: "interviewing", reason: null }],
    "employers skip steps");
  assert.equal(stubs("ApplicationTransitionDialog").length, 0);
  assert.match(view.root.text, /app-0：已投递 → 面试/u);
  await view.button("撤销")!.props.onClick();
  await settle();
  assert.equal(applications[0].status, "applied");
  assert.equal(transitions[1].transition.correction, true, "the history says it was taken back");
  assert.equal(view.button("撤销"), undefined);
});

test("a refusal and a further round still ask for their note", async (t) => {
  const view = await board(t, "applied", "interviewing");
  const choose = async (index: number, label: string) => {
    await view.root.byClass("tracker-status-trigger")[index]!.props.onClick();
    await settle();
    await view.button(label)!.props.onClick();
    await settle();
  };
  await choose(0, "转为已拒绝");
  assert.equal(stub("ApplicationTransitionDialog").target, "rejected");
  stub("ApplicationTransitionDialog").onClose();
  await settle();
  await choose(1, "记录下一轮面试");
  assert.equal(stub("ApplicationTransitionDialog").target, "interviewing");
  assert.equal(transitions.length, 0, "nothing is written before the note");
});

test("several applications are marked as no response together, and taken back together", async (t) => {
  const view = await board(t, "applied", "screening", "offer");
  stub("TrackerViewToolbar").onSelect();
  await settle();
  const card = (id: string) => view.root.byClass("tracker-card")
    .find((node) => node.byTag("strong")[0]!.text === id)!;
  assert.equal(card("app-2").byClass("tracker-card-open")[0]!.props.disabled, true, "an offer is no silence");
  for (const id of ["app-0", "app-1"]) await card(id).byClass("tracker-card-open")[0]!.props.onClick();
  await settle();
  assert.equal(stubs("ApplicationDetailShell").length, 0, "a chosen card does not open");
  assert.match(view.root.text, /已选 2 条/u);
  await view.button("标为无回应")!.props.onClick();
  await settle();
  assert.deepEqual(applications.map((item) => item.status), ["no_response", "no_response", "offer"]);
  assert.match(view.root.text, /2 条投递已标为「无回应」/u);
  await view.button("撤销")!.props.onClick();
  await settle();
  assert.deepEqual(applications.map((item) => item.status), ["applied", "screening", "offer"]);
});

test("a card dropped on the results asks which result it was", async (t) => {
  const view = await board(t, "interviewing");
  await view.drag("app-0", 3);
  const choice = stub("DialogSelect");
  assert.deepEqual(choice.options.map((item: any) => item.value),
    ["", "offer", "rejected", "no_response"]);
  choice["onUpdate:modelValue"]("rejected");
  await settle();
  assert.doesNotMatch(view.root.text, /记为一次更正/u, "an ordinary step is not a correction");
  await view.submit();
  assert.deepEqual(transitions[0].transition, { toStatus: "rejected", reason: null });
});

test("a card dropped backwards is a correction to that column", async (t) => {
  const view = await board(t, "rejected", "applied");
  await view.drag("app-0", 1);
  assert.match(view.root.text, /记为一次更正/u);
  assert.equal(stubs("DialogSelect").length, 0, "one column, nothing to choose");
  await view.submit();
  assert.deepEqual(transitions[0].transition,
    { toStatus: "screening", reason: null, correction: true });
  await view.drag("app-1", 0);
  assert.equal(transitions.length, 1, "its own column changes nothing");
});

test("the status history marks a correction", async (t) => {
  const event = (id: string, over: Record<string, unknown>) => ({
    id, applicationId: "app", reason: null, occurredAt: "2026-12-02T02:00:00.000Z",
    operationId: id, createdAt: "2026-12-02T02:00:00.000Z", ...over,
  });
  const view = mountSfc(await loadComponent("ApplicationRecordPanel"), {
    application: applicationRecord("app", { status: "screening" }), notes: [], interviews: [],
    events: [
      event("e1", { fromStatus: "applied", toStatus: "rejected" }),
      event("e2", { fromStatus: "rejected", toStatus: "screening", correction: true }),
    ],
  });
  t.after(view.unmount);
  const rows = view.root.byClass("tracker-status-history")[0]!.byTag("li").map((row) => row.text);
  assert.doesNotMatch(rows[1]!, /更正/u);
  assert.match(rows[2]!, /更正/u);
});

// The first entry, "application recorded", is in the list too: the heading said 0 above one entry.
test("the number beside the status history is the number of entries below it", async (t) => {
  const event = {
    id: "e1", applicationId: "app", fromStatus: "applied", toStatus: "screening", reason: null,
    occurredAt: "2026-12-02T02:00:00.000Z", operationId: "e1", createdAt: "2026-12-02T02:00:00.000Z",
  };
  for (const [application, events, expected] of [
    [applicationRecord("app", { status: "applied" }), [], 1],
    [applicationRecord("app", { status: "screening" }), [event], 2],
    // The status was saved without its history entry; the page adds one for it.
    [applicationRecord("app", { status: "screening", syncStatus: "pending" }), [], 2],
  ] as const) {
    const view = mountSfc(await loadComponent("ApplicationRecordPanel"),
      { application, events, notes: [], interviews: [] });
    t.after(view.unmount);
    const history = view.root.byClass("tracker-status-history")[0]!;
    assert.equal(history.byTag("li").length, expected);
    assert.equal(history.byTag("header")[0]!.byTag("span")[0]!.text, String(expected));
  }
});
