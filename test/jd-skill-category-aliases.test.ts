import assert from "node:assert/strict";
import test from "node:test";

import type { JdCreateInput } from "../src/api/types.js";
import {
  assignRequirements,
  buildLocalJd,
  toJdRecord,
} from "../src/desktop/main/jd-library/jd-sync-mapping.js";
import { missingCriticalSkillEvidence } from "../src/resume/workspace/critical-skill-gate.js";

/** Saves a one-requirement JD the way the store does and reads it back. */
function saved(category: string) {
  const input: JdCreateInput = {
    title: "SRE", rawText: "必须精通 Kubernetes",
    requirements: [{
      text: "必须精通 Kubernetes", category, importance: "high", keywords: ["Kubernetes"],
    }],
  };
  const payload = buildLocalJd("jd-1", input, assignRequirements(input.requirements), "2026-01-01T00:00:00Z");
  return toJdRecord({
    payload, entityVersion: 1, operation: "create", syncStatus: "pending", changedAt: "",
  } as never).requirements[0]!;
}

const LABELS: Record<string, string[]> = {
  technology: [
    "skill", "skills", "Technical Skills", "tech", "tech_stack", "tech-stack", "hard skills",
    "tools", "programming language", "技能", "专业技能", "技术栈", "技术要求", "编程语言", "工具",
  ],
  soft_skill: ["soft_skill", "soft skills", "Soft-Skill", "软技能", "沟通能力"],
  qualification: [
    "experience", "years of experience", "education", "language", "certification",
    "学历", "工作经验", "语言能力", "任职资格", "专业要求",
  ],
  responsibility: ["responsibilities", "duties", "岗位职责", "工作内容"],
  domain: ["industry", "domain knowledge", "行业经验", "业务领域"],
  other: ["other", "其他", "benefits", "福利", "constructor"],
};

for (const [canonical, labels] of Object.entries(LABELS)) {
  test(`requirement labels saved as ${canonical}: ${labels.join(", ")}`, () => {
    assert.deepEqual(labels.map((label) => [label, saved(label).category]),
      labels.map((label) => [label, canonical]));
  });
}

test("a must-have skill without evidence is still asked about, whatever its label was", () => {
  for (const label of ["skills", "tech_stack", "技能", "技术栈"]) {
    const missing = missingCriticalSkillEvidence({
      sourceSnapshot: { jd: { requirements: [saved(label)] }, experiences: [] } as never,
    });
    assert.equal(missing.length, 1, label);
  }
});
