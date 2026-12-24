/** The requirements of a posting: its own lines, with what the model says about them. */
import type { JdRequirementImportance, JdRequirementV2Category } from "../api/types.js";
import { MAX_JD_REQUIREMENT_LINES, splitRequirementLines } from "./requirement-lines.js";
import type { JdProposalRequirement } from "./types.js";

/** `text` may be the first words of a line. */
export interface ClassifiedRequirement {
  text: string;
  category?: string;
  importance?: JdRequirementImportance;
  keywords?: string[];
}

const LEVEL = { high: "must_have", medium: "preferred", low: "optional" } as const;
const KIND: Record<string, JdRequirementV2Category> = {
  qualification: "qualification", experience: "qualification", education: "qualification",
  certification: "qualification", language: "qualification",
  responsibility: "responsibility", technology: "technology", skill: "technology",
  domain: "domain", soft_skill: "soft_skill",
};

/**
 * Every line the posting asks for, in its order. Words that no line begins with are the model's
 * reading of a text without a list; then its requirements stand alone, or some would come twice.
 */
export function jobRequirements(
  rawText: string, classified: readonly ClassifiedRequirement[] = [],
): JdProposalRequirement[] {
  const { required, preferred } = splitRequirementLines(rawText);
  const lines = [...required.map((text) => ({ text, importance: "high" as const })),
    ...preferred.map((text) => ({ text, importance: "medium" as const }))];
  const lineOf = ({ text }: ClassifiedRequirement) => lines.find((line) => covers(line.text, text));
  const found = classified.every(lineOf)
    ? lines.flatMap((line): ClassifiedRequirement[] => {
      const about = classified.filter((item) => lineOf(item) === line);
      // One line can ask for two things, and the model may name them one by one.
      if (about.length > 1) return about.map((item) => ({ importance: line.importance, ...item }));
      return [{ importance: line.importance, ...about[0], text: line.text }];
    })
    : [...classified];
  return found.slice(0, MAX_JD_REQUIREMENT_LINES).map((item, index) => proposed(item, index));
}

function proposed(item: ClassifiedRequirement, index: number): JdProposalRequirement {
  const category = item.category?.trim() || "other";
  const importance = item.importance ?? "high";
  return {
    clientId: `req-${index + 1}`, text: item.text, category, importance,
    keywords: item.keywords ?? [], v2Importance: LEVEL[importance], v2Category: KIND[category] ?? null,
  };
}

function covers(line: string, words: string): boolean {
  const [whole, part] = [squeeze(line), squeeze(words)];
  return part.length >= 2 && (whole.includes(part) || whole.length >= 4 && part.includes(whole));
}

function squeeze(value: string): string {
  return value.normalize("NFKC").replace(/[\s;；。.…]+/gu, "").toLocaleLowerCase();
}
