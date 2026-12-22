import assert from "node:assert/strict";
import test from "node:test";

import { setHostLanguage } from "../src/desktop/main/host-language.js";
import { BrowserWindowPresentation } from
  "../src/desktop/main/browser/browser-window-presentation.js";

test("Browser presentation keeps the App locale when Shell ready has no override", () => {
  const presentation = new BrowserWindowPresentation();
  assert.equal(presentation.apply({ locale: "en-US", theme: "dark" }), true);
  assert.equal(presentation.locale, "en-US");
  assert.equal(presentation.theme, "dark");
  assert.equal(presentation.setLocale(undefined), false);
  assert.equal(presentation.locale, "en-US");
});

test("the browser window speaks the language of the app, also when nobody names one", () => {
  try {
    setHostLanguage("en-US");
    let changes = 0;
    const presentation = new BrowserWindowPresentation(() => { changes += 1; });
    presentation.apply({ theme: "light" });
    assert.equal(presentation.locale, "en-US", "opened by the Agent or the tour");
    presentation.apply({ locale: "en-US" });
    setHostLanguage("zh-CN");
    assert.equal(presentation.locale, "zh-CN", "switched while the window is open");
    assert.equal(changes, 1);
  } finally {
    setHostLanguage("zh-CN");
  }
});
