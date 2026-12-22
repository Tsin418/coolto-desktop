import { createHash } from "node:crypto";

import type { ExperienceReader, JdReader, JdRequirement } from "../api/types.js";
import { validateMatchExperienceReferences } from "./experience-evidence-validator.js";
import type { MatchReport } from "./types.js";

/**
 * Whether a report still describes the current JD and the current text of every experience
 * it used. Needs nothing but the report, so it also answers for one read back from disk.
 */
export async function matchReportIsCurrent(
  report: MatchReport,
  jds: Pick<JdReader, "getJd">,
  experiences: ExperienceReader,
): Promise<boolean> {
  const jd = await present(jds.getJd(report.jd.jdId));
  if (!jd || jd.jdHash !== report.jd.jdHash) return false;
  if (jdRequirementsHash(jd.requirements) !== report.jd.requirementsHash) return false;
  for (const { experienceId } of report.experiences) {
    // Read first: "cannot be read right now" must not look like "no longer matches".
    if (!await present(experiences.getExperience(experienceId))) return false;
  }
  return validateMatchExperienceReferences(experiences, report.experiences)
    .then(() => true, () => false);
}

/** Pins what a report was scored against; jdHash does not cover edited requirements. */
export function jdRequirementsHash(requirements: readonly JdRequirement[]): string {
  return createHash("sha256").update(JSON.stringify(requirements.map((item) =>
    [item.id, item.text, item.v2Importance ?? item.importance]))).digest("hex");
}

/** Local readers report a deleted record as "… 不存在"; any other failure is passed on. */
async function present<T>(read: Promise<T>): Promise<T | undefined> {
  try {
    return await read;
  } catch (error: unknown) {
    if (error instanceof Error && /不存在/u.test(error.message)) return undefined;
    throw error;
  }
}
