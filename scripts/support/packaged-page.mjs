import { setTimeout as sleep } from "node:timers/promises";

import { captureScreenshot, evaluate } from "./coolto-desktop-cdp.mjs";

/** What a person does in a page of the packaged app: look, click, type, choose or drop a file. */
export function pageActions(session) {
  const js = (expression) => evaluate(session, expression);
  const actions = {
    js,
    session,
    text: () => js("document.body.innerText"),
    shot: (path) => captureScreenshot(session, path),
    async until(what, expression, timeoutMs = 20_000) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const value = await js(expression).catch((error) => {
          // A page too busy to answer one request in time is slow, not gone: the time of this wait
          // decides, and the line in the log keeps the slowness in sight.
          if (!/^CDP request timed out/u.test(error?.message ?? "")) throw error;
          console.warn(`slow page: one request got no answer in time while waiting for ${what}`);
          return undefined;
        });
        if (value) return value;
        if (Date.now() > deadline) throw new Error(`Waited ${timeoutMs / 1000}s for: ${what}`);
        await sleep(200);
      }
    },
    /**
     * Clicks a visible control with the mouse: a CSS selector, an exact label, or
     * `{ css, text }` for the first match of the selector that contains the text.
     */
    async click(target, timeoutMs = 10_000) {
      const name = typeof target === "string" ? target : `${target.css} with ${target.text}`;
      const place = () => actions.until(`a clickable "${name}"`, `(${locate})(${JSON.stringify(target)})`, timeoutMs);
      const point = await atRest(place);
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
        await session.send("Input.dispatchMouseEvent", {
          type, x: point.x, y: point.y, clickCount: 1,
          button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0,
        });
      }
      await sleep(200);
    },
    /** Replaces what a field holds. Selecting by script needs neither Ctrl nor Cmd. */
    async fill(selector, text) {
      await actions.click(selector);
      await js(`(() => {
        const field = document.querySelector(${JSON.stringify(selector)});
        if (field.isContentEditable) getSelection().selectAllChildren(field); else field.select();
      })()`);
      await session.send("Input.insertText", { text });
      await sleep(100);
    },
    /** Date and time fields take no typed text that works in every language. */
    async setValue(selector, value) {
      await actions.until(`the field ${selector}`, `Boolean(document.querySelector(${JSON.stringify(selector)}))`);
      await js(`(() => {
        const field = document.querySelector(${JSON.stringify(selector)});
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, ${JSON.stringify(value)});
        for (const type of ["input", "change"]) field.dispatchEvent(new Event(type, { bubbles: true }));
      })()`);
    },
    async press(key) {
      const [code, text] = { Enter: [13, "\r"], Escape: [27] }[key];
      const event = { key, code: key, windowsVirtualKeyCode: code };
      await session.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...event, ...(text ? { text } : {}) });
      await session.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    },
    /** Loads the page anew, as after a crash of the page, and waits until it shows something. */
    async reload(prepare = "undefined") {
      await js(`${prepare}; window.beforeReload = true`);
      await session.send("Page.reload");
      await actions.replaced();
    },
    /** The page cannot answer while it is being replaced. */
    async replaced(timeoutMs = 30_000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await js("!window.beforeReload && document.body.innerText.length > 40").catch(() => false)) return;
        await sleep(200);
      }
      throw new Error("The page did not come back after a reload");
    },
    useChinese: () => actions.reload("localStorage.setItem('coolto-locale', 'zh-CN')"),
    async chooseFile(selector, path) {
      const { root } = await session.send("DOM.getDocument", { depth: 0 });
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      if (!nodeId) throw new Error(`No file field ${selector}`);
      await session.send("DOM.setFileInputFiles", { nodeId, files: [path] });
    },
    async dropFile(selector, path) {
      const place = () => actions.until(`a place to drop on: ${selector}`, `(${locate})(${JSON.stringify(selector)})`);
      const point = await atRest(place);
      const data = { items: [], files: [path], dragOperationsMask: 1 };
      for (const type of ["dragEnter", "dragOver", "drop"]) {
        await session.send("Input.dispatchDragEvent", { type, x: point.x, y: point.y, data });
      }
    },
  };
  return actions;
}

/** Lists scroll, cards slide in and pages fade over: the point where the control has come to rest. */
async function atRest(place) {
  let point = await place();
  for (let before; before?.x !== point.x || before?.y !== point.y;) {
    before = point;
    await sleep(100);
    point = await place();
  }
  return point;
}

/** Runs in the page. */
const locate = String(function locate(target) {
  const label = (element) => (element.innerText.trim() || element.getAttribute("aria-label") || "")
    .replace(/\s+/gu, " ");
  const shown = (selector) => [...document.querySelectorAll(selector)].filter((item) => item.getClientRects().length);
  const element = typeof target === "object"
    ? shown(target.css).find((item) => label(item).includes(target.text))
    : /^(?:[a-z]*\[|[.#])/u.test(target)
      ? document.querySelector(target)
      : shown("button,[role=button],[role=tab],[role=menuitem],a").findLast((item) => label(item) === target);
  if (!element || element.disabled) return null;
  element.scrollIntoView({ block: "nearest" });
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const top = document.elementFromPoint(x, y);
  return top && (element.contains(top) || top.contains(element)) ? { x, y } : null;
});
