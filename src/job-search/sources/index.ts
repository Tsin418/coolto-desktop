import type { JobKind, JobSearchSource } from "../types.js";
import { baiduSource } from "./baidu.js";
import { didiSource } from "./didi.js";
import { himalayasSource } from "./himalayas.js";
import { hkGovernmentSource } from "./hk-government.js";
import { jobicySource } from "./jobicy.js";
import { ncssSource } from "./ncss.js";
import { tencentSource } from "./tencent.js";
import { workableSource } from "./workable.js";

/** Each was read with a real request on 2026-12-24; `scripts/check-job-sources.ts` repeats that. */
export const JOB_SEARCH_SOURCES: readonly JobSearchSource[] = [
  tencentSource, didiSource, baiduSource, ncssSource, workableSource, hkGovernmentSource, himalayasSource, jobicySource,
];

export function jobSearchSource(id: string): JobSearchSource | undefined {
  return JOB_SEARCH_SOURCES.find((source) => source.id === id);
}

export function sourcesFor(kind: JobKind): JobSearchSource[] {
  return JOB_SEARCH_SOURCES.filter((source) => source.kinds.includes(kind));
}
