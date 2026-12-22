import {
  JD_REQUIREMENT_V2_CATEGORIES,
  type JdRequirementV2Category,
} from "../../../api/types.js";

/**
 * The model writes free-text labels ("skills", "tech_stack", "技术栈"). The first matching rule
 * wins, so the narrower meanings come first: "soft skills" before "skills", "行业经验" before
 * "经验", "编程语言" before "语言".
 */
const LABEL_RULES: ReadonlyArray<readonly [JdRequirementV2Category, RegExp]> = [
  ["soft_skill", /soft|communicat|interpersonal|软技能|软实力|综合素质|沟通|协作/u],
  ["responsibility", /responsib|dut(?:y|ies)|职责|工作内容/u],
  ["technology", /skill|\btech|\btools?\b|programming|framework|技能|技术|工具|编程|框架/u],
  ["domain", /domain|industry|行业|领域/u],
  ["qualification",
    /qualif|experience|education|degree|language|certif|学历|学位|教育|经验|经历|语言|证书|资质|资格|任职|^专业(?:背景|要求)?$/u],
];

export function canonicalRequirementCategory(
  v2: JdRequirementV2Category | undefined,
  legacy: string,
): string {
  if (v2) return v2;
  const label = legacy.trim().toLowerCase().replace(/[\s_-]+/gu, " ");
  return LABEL_RULES.find(([, pattern]) => pattern.test(label))?.[0] ?? "other";
}

export function isV2RequirementCategory(
  value: string,
): value is JdRequirementV2Category {
  return (JD_REQUIREMENT_V2_CATEGORIES as readonly string[]).includes(value);
}
