import assert from "node:assert/strict";
import test from "node:test";

import { turnGovernorError, OUTPUT_REPETITION_ERROR } from "../src/agent/agent-errors.js";
import { createRunTerminal } from "../src/desktop/main/agent-run-terminal.js";

const NO_PROGRESS = /连续无有效进展/u;
const terminalMessage = (text: string) => createRunTerminal({
  cancelled: false, error: new Error(text), now: "2026-01-01T00:00:00.000Z",
}).message ?? "";

test("a provider error mentioning 'returned' is not reported as a stall", () => {
  for (const text of [
    "Provider returned an error stop reason",
    "502 Bad Gateway: upstream returned invalid response",
    "Model returned an empty turnover payload",
  ]) {
    assert.doesNotMatch(terminalMessage(text), NO_PROGRESS, text);
  }
});

test("run guard stops are still reported as lack of progress", () => {
  for (const text of [
    OUTPUT_REPETITION_ERROR,
    turnGovernorError("maximum_turns"),
    "Agent stopped after reaching the maximum turn count",
    "max turns exceeded",
    "operation limit reached",
  ]) {
    assert.match(terminalMessage(text), NO_PROGRESS, text);
  }
});
