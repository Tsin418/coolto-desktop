import { COMPANY, COURSES, EDUCATION_LINE } from "./packaged-fixtures.mjs";

export const call = (name, args) => ({ toolCalls: [{ name, args }] });

/** Writes a tailored resume: every sentence of the imported files, for the job saved from the chat. */
export function generateResume(results, seen) {
  const workspace = results.findLast((result) => result?.candidateId && result.nextAction);
  if (workspace) return continueWorkspace(workspace, seen);
  // The app drops older tool results from the conversation, as it does for a real model.
  const experiences = results.findLast((result) => result?.items?.[0]?.currentContent)?.items;
  seen.jobId = results.findLast((result) => result?.items?.some((item) => item.company))
    ?.items.find((item) => item.company === COMPANY)?.id ?? seen.jobId;
  if (!experiences) {
    return { toolCalls: [
      { name: "search_jds", args: { limit: 50 } }, { name: "search_experiences", args: { limit: 100 } },
    ] };
  }
  const last = results.at(-1);
  if (typeof last === "string" || last.status) return { text: `生成停止：${JSON.stringify(last).slice(0, 300)}` };
  return call("create_resume_workspace", {
    generationStrategy: "tailored", jdId: seen.jobId, language: "zh-CN",
    experiences: experiences.filter((item) => item.category !== "education").map((item) => ({
      experienceId: item.id, tier: item.category === "work" ? "main" : "secondary",
      ...(item.category === "work" ? { localizedPosition: item.role || item.title } : {}),
    })),
    educationCoursework: experiences.filter((item) => item.category === "education").map((item) => ({
      experienceId: item.id, sourceQuote: EDUCATION_LINE.split("。")[0], courses: COURSES,
    })),
  });
}

/** Puts every sentence of the evidence into the page as it stands, one bullet per sentence. */
function continueWorkspace(workspace, seen) {
  const { nextAction } = workspace;
  const base = { candidateId: workspace.candidateId, expectedRevision: workspace.revision };
  seen.workspace = { status: workspace.status, mode: nextAction.mode, layout: workspace.layout, readiness: workspace.readiness };
  if (nextAction.mode === "group_work_units") {
    return call("apply_resume_content", { ...base, workUnits: nextAction.itemTargets.map((target) => ({
      itemId: target.itemId,
      units: target.evidence.map((evidence, index) => ({
        label: `工作单元${index + 1}${evidence.text.slice(0, 8)}`,
        kind: target.sourceExperienceId ? "responsibility" : "skill_group",
        evidenceIds: [evidence.evidenceId],
      })),
    })) });
  }
  if (nextAction.mode === "write_item_lines" && !seen.wroteLines) {
    seen.wroteLines = true;
    return call("apply_resume_content", { ...base, items: nextAction.itemTargets.map((target) => ({
      itemId: target.itemId,
      bullets: (target.availableWorkUnits ?? []).map((unit) => {
        const evidence = unit.evidence
          ?? target.availableEvidence.filter((item) => unit.evidenceIds.includes(item.evidenceId));
        const text = evidence.map((item) => item.text).join("").replace(/。$/u, "");
        return {
          text, origin: "grounded", plannedLines: Math.max(1, Math.ceil(text.length / 52)),
          evidenceIds: evidence.map((item) => item.evidenceId), workUnitIds: [unit.workUnitId ?? unit.id],
        };
      }),
    })) });
  }
  return { text: "简历草稿已保留在本机。" };
}
