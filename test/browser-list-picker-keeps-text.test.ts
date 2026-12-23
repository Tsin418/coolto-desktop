import assert from "node:assert/strict";
import test from "node:test";

import { pickListOption, type ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

/**
 * A text field with suggestions (city, school): what stands in the input IS the answer, and the
 * list below only offers entries that contain what was typed.
 */
function suggestField(value: string, cities: string[]) {
  const listStyle: Record<string, string> = { position: "absolute", top: "40", display: "none" };
  const styles = cities.map(() => ({ display: "block" } as Record<string, string>));
  const filter = (query: string) => cities.forEach((city, at) => {
    styles[at]!.display = city.toLowerCase().includes(query.toLowerCase()) ? "block" : "none";
  });
  const input: MiniNode = {
    tag: "input", attrs: { "data-fill-id": "f", id: "city", role: "combobox", type: "text" }, value,
    on: {
      click: () => { listStyle.display = "block"; },
      input: (_event, el) => { listStyle.display = "block"; filter(el.value ?? ""); },
      blur: () => { listStyle.display = "none"; },
    },
  };
  const page = miniPage(
    { tag: "div", children: [{ tag: "label", attrs: { for: "city" }, children: ["City"] }, input] },
    { tag: "div", attrs: { role: "listbox" }, style: listStyle,
      children: cities.map((city, at) => ({ tag: "div", attrs: { role: "option" }, style: styles[at]!, children: [city] })) },
  );
  const host: ListPickerHost = { check: async () => undefined, run: async <T>(script: string) => page.run<Promise<T>>(script) };
  return { host, field: page.document.querySelector("input")! };
}

test("a value that is not offered leaves the text the field already held", async () => {
  const { host, field } = suggestField("Shanghai", ["Shanghai", "Hangzhou Bay", "Hangzhou East"]);
  const error = await pickListOption(host, "f", "Hangzhou").then(() => null, (reason: Error) => reason);
  assert.match(error?.message ?? "", /option_not_found.*字段保持原样/u, "the tool says the field was left as it was");
  assert.equal(field.value, "Shanghai", "but the answer that stood in the field is gone");
});
