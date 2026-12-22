import { createHash } from "node:crypto";

import type { ExperienceReader, JdReader } from "../../src/api/types.js";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export const GAP = "没有大型 Vue 项目经验";

/** One job and one experience of the user; tests change them to make a report outdated. */
export function localData() {
  const experience = { revisionId: "rev-1", content: "主导 React 组件开发" };
  const jd = { jdHash: "jd-hash-1", requirementText: "精通 Vue" };
  const failures: { jd?: Error; experience?: Error } = {};
  const jds = {
    getJd: async (id: string) => {
      if (failures.jd) throw failures.jd;
      return {
        id, title: "前端工程师", company: "字节跳动", jdHash: jd.jdHash,
        requirements: [{
          id: "req-1", text: jd.requirementText, category: "skill", importance: "high",
          keywords: [], weight: null, v2Importance: "must_have", v2Category: null,
        }],
      };
    },
  } as unknown as JdReader;
  const experiences = {
    getExperience: async (id: string) => {
      if (failures.experience) throw failures.experience;
      return {
        id, title: "前端工程师", status: "active", syncStatus: "clean", deletedAt: null,
        currentRevisionId: experience.revisionId,
        currentRevision: {
          id: experience.revisionId, experienceId: id,
          content: experience.content, revisionHash: hash(experience.content),
        },
      };
    },
  } as unknown as ExperienceReader;
  const rewrite = () => Object.assign(experience, { revisionId: "rev-2", content: "主导 Vue 组件开发" });
  const restore = () => Object.assign(experience, { revisionId: "rev-1", content: "主导 React 组件开发" });
  return { experience, jd, failures, jds, experiences, rewrite, restore };
}

export function analysisArguments(data: ReturnType<typeof localData>) {
  return {
    jdId: "jd-1",
    dimensions: ["skills", "experience", "education", "overallImpression"]
      .map((dimension) => ({ dimension, score: 80, rationale: "r" })),
    highlights: [],
    gaps: [{ requirementId: "req-1", explanation: GAP, suggestion: "补充 Vue 项目" }],
    usedExperiences: [{
      experienceId: "exp-1", revisionId: data.experience.revisionId, contentHash: hash(data.experience.content),
    }],
    coverageRatio: 0, evidenceCompleteness: 0,
  };
}
