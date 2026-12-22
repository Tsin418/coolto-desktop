import assert from "node:assert/strict";
import test from "node:test";
import type { WebContents } from "electron";

import { BrowserCaptchaDetector } from "../src/desktop/main/browser/browser-captcha-detector.js";
import type { CaptchaDetection } from "../src/browser/types.js";

// Write access can move to another tab without being revoked in between (managed tasks grant
// per tool call). The CAPTCHA hand-over has to watch the page the agent is on now.
function page(name: string, probes: string[]): WebContents {
  return {
    isDestroyed: () => false,
    executeJavaScript: async () => { probes.push(name); return null; },
  } as unknown as WebContents;
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("starting on another tab moves the CAPTCHA probe to that tab", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const probes: string[] = [];
  const detector = new BrowserCaptchaDetector();
  const callbacks = { onDetected: (_detection: CaptchaDetection) => undefined };
  const jobs = page("jobs", probes);
  detector.start(jobs, callbacks);
  t.mock.timers.tick(2_000);
  await settle();
  detector.start(page("apply", probes), callbacks);
  t.mock.timers.tick(2_000);
  await settle();
  assert.equal(probes.at(-1), "apply");
  detector.stop();
  assert.equal(detector.isActive(), false);
});

test("starting again on the same tab keeps the running probe and its timing", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const probes: string[] = [];
  const detector = new BrowserCaptchaDetector();
  const jobs = page("jobs", probes);
  const callbacks = { onDetected: () => undefined };
  detector.start(jobs, callbacks);
  t.mock.timers.tick(1_500);
  detector.start(jobs, callbacks);
  t.mock.timers.tick(500);
  await settle();
  assert.ok(probes.length > 0, "a grant before every tool call must not keep postponing the probe");
  detector.stop();
});
