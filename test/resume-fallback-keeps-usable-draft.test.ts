import assert from "node:assert/strict";
import test from "node:test";

import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { strategyFallbackMessage } from "../src/desktop/main/resume-strategy-messages.js";
import { translateSentences } from "../src/desktop/renderer/src/i18n/host-sentences.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { requestResumeStrategyChoice } from "../src/resume/strategy/choice-approval.js";
import { STRATEGY_FALLBACK_MESSAGE, tailoredResumeFallbackDecision } from
  "../src/resume/strategy/tailored-fallback.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

async function stopped(code: "bullet_tail_too_short" | "page_overflow") {
  const workspace = structuredClone((await createReadySaveFixture()).ready);
  workspace.compileResult.qualified = false;
  workspace.compileResult.violations = [{ code, message: code }];
  const decision = tailoredResumeFallbackDecision(workspace, "maximum_turns");
  assert.ok(decision);
  const card = await requestResumeStrategyChoice(
    new ApprovalManager(new ApprovalStore(), new ActionExecutorRegistry()), workspace, decision);
  return { message: strategyFallbackMessage(workspace), card };
}

// A full page whose only fault was short last lines could be exported after a confirmation, but the
// chat said no reliable resume was written and offered the general resume or giving up.
test("a draft that can still be used is not called a failure", async () => {
  const { message, card } = await stopped("bullet_tail_too_short");
  assert.match(message, /草稿已保留。目前未达标：有要点的最后一行太短。.*保存或导出/u);
  assert.match(message, /通用简历/u);
  assert.equal(card.title, "这份针对性简历仍未达标");
  assert.match(card.description, /草稿已保留.*保存或导出/u);
  assert.doesNotMatch(message + card.title + card.description, /可信|事实可靠/u);
  setLocale("en-US");
  try {
    for (const text of [translateSentences(message), translate(card.title), translate(card.description)]) {
      assert.doesNotMatch(text, /\p{Script=Han}/u, text);
    }
  } finally { setLocale("zh-CN"); }
});

test("a draft that cannot be used does not promise an export", async () => {
  const { message, card } = await stopped("page_overflow");
  assert.equal(message, STRATEGY_FALLBACK_MESSAGE);
  assert.doesNotMatch(card.description, /导出/u);
});
