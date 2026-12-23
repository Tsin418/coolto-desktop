import assert from "node:assert/strict";
import test from "node:test";

import { pickListOption, type ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";
import type { PageListView } from "../src/desktop/main/browser/browser-list-scripts.js";

// A path through a cascading list also works when the list has a search box.

/**
 * A cascading select with a search box, as the host sees it (in the manner of the widget of
 * browser-list-picker.test.ts). Like antd's Cascader, it draws its entries anew when a search
 * begins or ends, so the elements the host has seen before - and the ids it gave them - are gone.
 */
function searchableCascader(top: string[], children: Record<string, string[]>) {
  let drawn = 0;
  let found: string[] | null = null;
  let shown = "";
  const picked: string[] = [];
  const id = (column: number, text: string) => `r${drawn}:${column}:${text}`;
  const view = (): PageListView => ({
    ok: true, open: true, searchable: true, scrollable: false, shown, before: "", label: "所在城市",
    entries: (found ? [found] : [top, ...picked.map((item) => children[item] ?? [])])
      .flatMap((list, column) => list.map((text) => ({ id: id(column, text), text, column, disabled: false }))),
  });
  const host: ListPickerHost = {
    check: async () => undefined,
    run: async <T>(script: string): Promise<T> => {
      const entry = /findEl\("(r\d+:\d+:[^"]+)"\);\s*if \(!entry/u.exec(script)?.[1];
      const query = /typeText\(box, ("(?:[^"\\]|\\.)*")\)/u.exec(script)?.[1];
      if (script.includes("isTextInput:")) return { ok: true, id: "field", isTextInput: true } as T;
      if (script.includes("delete window[STATE]")) return { ...view(), entries: [], problem: "" } as T;
      if (query !== undefined) {
        const text = JSON.parse(query) as string;
        drawn += 1;
        // Search results are whole paths, written the way the component writes them.
        found = text === "" ? null : Object.entries(children).flatMap(([province, cities]) =>
          cities.map((city) => `${province} / ${city}`)).filter((path) => path.includes(text));
        return view() as T;
      }
      if (entry) {
        const [render, column, text] = [entry.split(":")[0], Number(entry.split(":")[1]), entry.split(":").slice(2).join(":")];
        // buildPressEntryScript: `if (!entry || ...) return fail('list_changed')` - the element is gone.
        if (render !== `r${drawn}`) return { ok: false, reason: "list_changed", open: false, entries: [], searchable: false, scrollable: false, shown: "", before: "", label: "" } as T;
        picked.splice(column, picked.length, text);
        shown = picked.length === 2 ? picked.join(" / ") : "";
        return view() as T;
      }
      return view() as T;
    },
  };
  return { host, picked };
}

test("a path is walked through a cascading list that can also be searched", async () => {
  const list = searchableCascader(["广东省", "浙江省"], { 浙江省: ["宁波市", "杭州市"], 广东省: ["深圳市"] });
  const result = await pickListOption(list.host, "f", "浙江省/杭州市").then((picked) => picked.shown, (error: Error) => error.message);
  assert.equal(result, "浙江省 / 杭州市");
});
