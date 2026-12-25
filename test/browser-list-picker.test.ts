import assert from "node:assert/strict";
import test from "node:test";

import { matching, pickListOption, type ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";
import { buildCloseListScript, type PageListView } from "../src/desktop/main/browser/browser-list-scripts.js";

interface Widget {
  label?: string;
  /** Entries on show; a long list shows a window of them. */
  entries: string[];
  windowSize?: number;
  search?: (query: string) => string[];
  children?: Record<string, string[]>;
  /** What the field shows after a press. */
  shows?: (picked: string[]) => string;
  trigger?: boolean;
}

/** A page component as the host sees it: every script answers with a view of the list. */
function widget(spec: Widget) {
  let at = 0;
  let shown = "";
  let entries = spec.entries;
  const picked: string[] = [];
  const checked: string[] = [];
  let closed = 0;
  const size = spec.windowSize ?? 1000;
  const columns = () => [entries.slice(at, at + size), ...picked.map((item) => spec.children?.[item] ?? [])];
  const view = (scrollable = entries.length > size): PageListView => ({
    ok: true, open: true, searchable: !!spec.search, scrollable, shown, before: "", label: spec.label ?? "学校",
    entries: columns().flatMap((list, column) => list.map((text) => (
      { id: `${column}:${text}`, text, column, disabled: false }))),
  });
  const host: ListPickerHost = {
    check: async (id) => { checked.push(id); },
    run: async <T>(script: string): Promise<T> => {
      const entry = /findEl\("(\d+:[^"]+)"\);\s*if \(!entry/u.exec(script)?.[1];
      const query = /typeText\(box, ("(?:[^"\\]|\\.)*")\)/u.exec(script)?.[1];
      let result: unknown = view();
      if (script.includes("isTextInput:")) result = { ok: true, id: "field", isTextInput: !spec.trigger };
      else if (script.includes("delete window[STATE]")) { closed += 1; result = { ...view(), entries: [], problem: "" }; }
      else if (entry) {
        const [column, text] = [Number(entry.split(":")[0]), entry.slice(entry.indexOf(":") + 1)];
        picked.splice(column, picked.length, text);
        shown = spec.shows ? spec.shows(picked) : text;
        result = view();
      } else if (query !== undefined) {
        entries = JSON.parse(query) === "" ? spec.entries : spec.search!(JSON.parse(query) as string);
        result = view();
      } else if (script.includes("scroller.scrollTop = 0")) { at = 0; result = view(true); }
      else if (script.includes("scroller.scrollTop = from +")) {
        const next = Math.min(at + size, Math.max(0, entries.length - size));
        const moved = next !== at;
        at = next;
        result = view(moved);
      }
      return result as T;
    },
  };
  return { host, picked, checked, closed: () => closed };
}

test("an entry far down a long list is found by scrolling, and only the same text is taken", async () => {
  const many = Array.from({ length: 300 }, (_, at) => `第${at + 1}大学`);
  const list = widget({ entries: many, windowSize: 10 });
  assert.equal((await pickListOption(list.host, "f", "第287大学")).shown, "第287大学");
  assert.deepEqual(list.picked, ["第287大学"]);
  assert.deepEqual(list.checked, ["0:第287大学"], "the host judged the entry before the click");
});

test("a searchable list is asked for the value, then for the part before the comma", async () => {
  const asked: string[] = [];
  const list = widget({ entries: [], search: (query) => {
    asked.push(query);
    return query === "Hangzhou" ? ["Hangzhou, Zhejiang, China", "Hangzhou Bay"] : [];
  } });
  await pickListOption(list.host, "f", "Hangzhou, Zhejiang, China");
  assert.deepEqual(asked, ["Hangzhou, Zhejiang, China", "Hangzhou"]);
  assert.deepEqual(list.picked, ["Hangzhou, Zhejiang, China"]);
});

test("a value that is not in the list leaves the field alone and names what is there", async () => {
  const list = widget({ entries: ["LinkedIn", "Company website"] });
  await assert.rejects(pickListOption(list.host, "f", "Employee referral"),
    (error: Error) => /option_not_found/u.test(error.message) && /LinkedIn/u.test(error.message));
  assert.deepEqual(list.picked, []);
  assert.ok(list.closed() > 0, "the menu does not stay open over the page");
});

test("a cascading list is walked level by level", async () => {
  const list = widget({
    entries: ["广东省", "浙江省"], children: { 浙江省: ["宁波市", "杭州市"], 广东省: ["深圳市"] },
    shows: (picked) => picked.length === 2 ? picked.join(" / ") : "",
  });
  const picked = await pickListOption(list.host, "f", "浙江省/杭州市");
  assert.equal(picked.shown, "浙江省 / 杭州市");
  assert.deepEqual(list.checked, ["0:浙江省", "1:杭州市"]);
});

test("levels are told apart by place or, when one replaces the other, by being new", () => {
  const entry = (text: string, column: number) => ({ id: text + column, text, column, disabled: false });
  const above = { column: 0, texts: new Set(["北京", "四川"]) };
  assert.equal(matching([entry("北京", 0), entry("北京", 1)], "北京", above)?.id, "北京1");
  assert.equal(matching([entry("成都", 0), entry("绵阳", 0)], "成都", above)?.id, "成都0");
  assert.equal(matching([entry("北京", 0), entry("四川", 0)], "北京", above), null, "the level above never answers twice");
});

test("a click that did not reach the field is reported, not claimed", async () => {
  const list = widget({ entries: ["本科", "硕士"], shows: () => "" });
  await assert.rejects(pickListOption(list.host, "f", "硕士"), /not_selected/u);
});

test("the answers themselves can make a question personal, and a trigger is judged first", async () => {
  const gender = widget({ label: "请选择", entries: ["男", "女", "不愿透露"] });
  await assert.rejects(pickListOption(gender.host, "f", "不愿透露"), /sensitive_field/u);
  assert.deepEqual(gender.picked, []);
  const refused = widget({ entries: ["A"], trigger: true });
  refused.host.check = async () => { throw new Error("提交控件"); };
  await assert.rejects(pickListOption(refused.host, "f", "A"), /提交控件/u);
});

test("a country in a list of dialling codes is the entry that only adds the code", async () => {
  const list = widget({ entries: ["United States +1", "Chile +56", "China +86"] });
  await pickListOption(list.host, "f", "China");
  assert.deepEqual(list.picked, ["China +86"]);
  const entry = (text: string) => ({ id: text, text, column: 0, disabled: false });
  assert.equal(matching([entry("China +86"), entry("China")], "China")?.id, "China", "the same text still wins");
  assert.equal(matching([entry("China Macau +853")], "China"), null, "another place is not the same answer");
});

test("when nothing matches, the entries that hold the words are named first", async () => {
  const entries = [...Array.from({ length: 60 }, (_, at) => `Republic ${at}`), "Korea, South"];
  await assert.rejects(pickListOption(widget({ entries }).host, "f", "Korea"),
    (error: Error) => /\["Korea, South",/u.test(error.message));
});

test("a list that says nothing was found and what to try has offered no answer", () => {
  const source = /const NOTICE = (\/.*\/i);/u.exec(buildCloseListScript())![1]!;
  const notice = new RegExp(source.slice(1, -2), "i");
  for (const text of ["No location found. Try entering a different location", "No results found", "暂无数据"]) {
    assert.ok(notice.test(text), text);
  }
  for (const text of ["No", "No, I am not", "No preference", "No experience. Willing to learn"]) assert.ok(!notice.test(text), text);
});
