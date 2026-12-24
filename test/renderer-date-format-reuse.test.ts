import assert from "node:assert/strict";
import test from "node:test";

import { shortDate } from "../src/desktop/renderer/src/lib/short-date.js";
import { dayTime } from "../src/desktop/renderer/src/tracker/schedule-time.js";

test("hundreds of dates on a board use a few formatters, not one each", () => {
  const now = Date.parse("2026-12-24T12:00:00.000Z");
  const draw = () => Array.from({ length: 200 }, (_, index) => {
    const value = new Date(now + (index - 100) * 86_400_000).toISOString();
    return [shortDate(value, now), dayTime(value, now)];
  });
  const first = draw();
  const Real = Intl.DateTimeFormat;
  let built = 0;
  Intl.DateTimeFormat = new Proxy(Real, { construct: (target, args) => { built += 1; return Reflect.construct(target, args); } });
  try {
    assert.deepEqual(draw(), first);
  } finally {
    Intl.DateTimeFormat = Real;
  }
  assert.equal(built, 0);
});
