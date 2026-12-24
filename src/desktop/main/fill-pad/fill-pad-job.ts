/** The job at the top of the fill window, as the apply panel would send it. */
import type { ApplyPackage } from "../../shared/types/apply.js";
import type { FillPadItem, FillPadJob, FillPadJobInput } from "../../shared/types/fill-pad.js";
import type { JobRepositorySnapshot } from "../../../job-assets/repository-types.js";
import { referralFor } from "../../../apply/referral.js";
import { applyResumeOptions, chosenResume, type ApplyResumeOption } from "../../renderer/src/apply/apply-resume-options.js";
import { nextWay } from "../../renderer/src/apply/apply-carry.js";
import { TEXT_LABELS } from "../../renderer/src/apply/apply-ways.js";

export interface PadJob {
  view: FillPadJob;
  resume: ApplyResumeOption | undefined;
  ready: ApplyPackage;
  url: string | null;
}

/** Nothing when the job is gone. */
export function padJob(
  input: FillPadJobInput, snapshot: JobRepositorySnapshot, ready: ApplyPackage,
): PadJob | undefined {
  const jd = snapshot.jds.find(({ id }) => id === input.jdId);
  if (!jd) return undefined;
  const way = input.way ?? ready.draft.way ?? nextWay(jd, input.carried?.way);
  const resume = chosenResume(applyResumeOptions(snapshot, jd.id), input.resume ?? ready.draft.resume ?? null,
    input.carried?.resume);
  const written = ready.draft.messages[way];
  const plain = ready.templates[way];
  const referral = referralFor({ way, ...(ready.draft.referral ? { referral: ready.draft.referral } : {}) }, ready.referral);
  const fields: Array<[string, string, string | null | undefined]> = [
    ["company", "公司", jd.company], ["role", "职位", jd.targetRole?.trim() || jd.title],
    ...(way === "email" ? [["subject", "邮件标题", written?.subject ?? plain.subject] as [string, string, string]] : []),
    ["message", TEXT_LABELS[way], written?.body ?? plain.body],
    ["code", "内推码", referral?.code], ["contact", "内推人", referral?.contact],
  ];
  const items: FillPadItem[] = fields.flatMap(([key, label, value]) =>
    value?.trim() ? [{ id: `job:${key}`, label, value: value.trim() }] : []);
  return {
    view: {
      jdId: jd.id, title: jd.title, company: jd.company?.trim() ?? "", way, items,
      resumeTitle: resume?.title ?? null, applications: jd.applications.length,
    },
    resume, ready, url: jd.sourceUrl,
  };
}
