import assert from "node:assert/strict";
import test from "node:test";

import { desktopErrorMessage } from "../src/desktop/renderer/src/chat/desktop-error-message.js";

const BALANCE = /余额不足/u;

test("digits that merely contain 402 are not reported as an empty balance", () => {
  for (const text of [
    "This model's maximum context length is 64000 tokens. However, your messages resulted in 64402 tokens.",
    "连接超时（14020 ms）",
  ]) assert.doesNotMatch(desktopErrorMessage(new Error(text)), BALANCE, text);
});

test("a provider's 402 answer is still reported as an empty balance", () => {
  for (const text of ["402: Insufficient Balance", "402 status code (no body)", "Request failed with status 402"]) {
    assert.match(desktopErrorMessage(new Error(text)), BALANCE, text);
  }
});
