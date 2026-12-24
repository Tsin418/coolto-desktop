import type { ApplyResumeChoice, ApplyWay, JobRepositoryJd } from "../../../shared/types.js";
import type { ApplyResumeOption } from "./apply-resume-options.js";
import { suggestedWay } from "./apply-ways.js";

/** What the job before was applied to with, offered for the next one. */
export interface ApplyCarried {
  resume?: ApplyResumeChoice;
  way?: ApplyWay;
}

/** A resume written for one job is never taken to another; only the user's own file or a general one. */
export function carriedResume(option: ApplyResumeOption | undefined): ApplyResumeChoice | undefined {
  return option && ["preferred", "original", "generic"].includes(option.kind) ? { ...option.choice } : undefined;
}

/** A referral or a visit in person was the user's own choice; every other way follows from the posting. */
export function keptCarried(before: ApplyCarried, used: ApplyCarried): ApplyCarried {
  const next: ApplyCarried = { ...before };
  if (used.resume) next.resume = used.resume;
  if (used.way === "referral" || used.way === "offline") next.way = used.way;
  else if (used.way) delete next.way;
  return next;
}

/** An address in the posting or a chat site says how; otherwise the choice made for the job before. */
export function nextWay(job: Pick<JobRepositoryJd, "sourceUrl" | "delivery">, carried: ApplyWay | undefined): ApplyWay {
  const suggested = suggestedWay(job);
  // A chat suggested for a job without a link says nothing about the posting.
  const stated = suggested === "email" || (suggested === "chat" && Boolean(job.sourceUrl));
  return stated ? suggested : carried ?? suggested;
}
