import assert from "node:assert/strict";
import test from "node:test";

import type { JdRequirement } from "../src/api/types.js";
import { gapLabel } from "../src/desktop/renderer/src/job-assets/match-report-labels.js";
import { bindMatchToRequirements } from "../src/match/requirement-binding.js";

const requirement = (id: string, v2Category: JdRequirement["v2Category"]): JdRequirement => ({
  id, text: id, category: v2Category ?? "other", importance: "high", keywords: [], weight: null, v2Importance: "must_have", v2Category,
});
const gap = (requirementId: string) => ({ requirementId, explanation: "没有写到", suggestion: "补充相关经历" });

test("a duty nobody mentions does not block the report, and is not called a must", () => {
  const jd = [requirement("设计订单系统", "responsibility"), requirement("熟悉 Go", "technology")];
  assert.throws(() => bindMatchToRequirements(jd, [], [gap("设计订单系统")]), /熟悉 Go/u);
  const { gaps } = bindMatchToRequirements(jd, [], [gap("设计订单系统"), gap("熟悉 Go")]);
  assert.deepEqual(gaps.map((item) => [item.severity, item.duty ?? false, gapLabel(item)]), [
    ["preferred", true, "岗位职责"], ["must_have", false, "必须"],
  ]);
  assert.doesNotThrow(() => bindMatchToRequirements(jd, [], [gap("熟悉 Go")]));
});
