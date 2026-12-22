import type { JobRepositoryJd, JobRepositoryResume } from "@desktop/types";
import type { TrackerAssetTarget } from "../tracker/tracker-navigation";
import { jobOptionLabel } from "./job-repository-labels.js";

export function jdTrackerTarget(jd: JobRepositoryJd): TrackerAssetTarget {
  return { kind: "jd", id: jd.id, title: jobOptionLabel(jd) };
}

export function resumeTrackerTarget(
  resume: JobRepositoryResume,
): TrackerAssetTarget | undefined {
  return resume.resumeId
    ? { kind: "resume", id: resume.resumeId, title: resume.entry.displayTitle }
    : undefined;
}
