import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// The bridge only compiles on macOS, so what can be checked here is its source: an
// EKEventStore opened before access was granted does not see the user's events, and the
// bridge used to keep that one store until the app was restarted.
test("the native calendar store is renewed after access is granted", async () => {
  const bridge = await readFile(
    new URL("../native/coolto-core/src/calendar_bridge.m", import.meta.url), "utf8",
  );
  const body = (name: string) => {
    const start = bridge.indexOf(name);
    assert.ok(start >= 0, name);
    return bridge.slice(start, bridge.indexOf("\n}\n", start));
  };
  assert.doesNotMatch(body("static EKEventStore *CooltoCalendarStore(void)"), /dispatch_once/u);
  const request = body("char *coolto_calendar_request_access(");
  const granted = request.indexOf("if (!granted) return");
  const renewed = request.indexOf("dispatch_sync(CooltoCalendarQueue(), ^{ CooltoStore = nil; });");
  assert.ok(granted >= 0 && renewed > granted, "renewed on the calendar queue, after the grant");
});
