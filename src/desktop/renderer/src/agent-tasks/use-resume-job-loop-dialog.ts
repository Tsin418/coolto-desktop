import { reactive } from "vue";

import type { DesktopApi, JobRepositoryResume } from "../../../shared/types.js";
import { translateFormat } from "../i18n/locale.js";
import { resumeHostLabel } from "../resume-workspace/resume-host-label.js";
import { jobBoardSource } from "./job-board-link.js";
import { useTaskProposal } from "./use-task-proposal.js";

const MAX_COMPANIES = 4;

export function useResumeJobLoopDialog(input: {
  api: DesktopApi;
  resume: JobRepositoryResume;
  started(taskId: string): void;
}) {
  const { prepare, fail, ...task } = useTaskProposal(input.api, input.started);
  const form = reactive({
    goal: translateFormat("用《{title}》找合适的岗位，填好申请等我提交", { title: resumeHostLabel(input.resume.entry.displayTitle) }),
    sources: [{ provider: "greenhouse" as "greenhouse" | "lever", sourceKey: "", company: "" }],
    applicationDomains: "",
    validDays: 7,
  });

  function addSource(): void {
    if (form.sources.length < MAX_COMPANIES) {
      form.sources.push({ provider: "greenhouse", sourceKey: "", company: "" });
    }
  }
  function removeSource(index: number): void {
    if (form.sources.length > 1) form.sources.splice(index, 1);
  }
  async function review(): Promise<void> {
    const resumeId = input.resume.resumeId;
    if (!resumeId) return fail("请先保存这份简历，再用它自动找岗");
    if (!form.goal.trim()) return fail("请写下这个任务要做什么");
    if (form.sources.some((item) => !item.sourceKey.trim() || !item.company.trim())) {
      return fail("请填写每个岗位来源的公司和招聘页网址");
    }
    for (const item of form.sources) {
      const source = jobBoardSource(item.sourceKey, item.provider);
      if (!source) return fail("认不出这个招聘页网址。目前支持 Greenhouse 和 Lever 的公开招聘页");
      Object.assign(item, source);
    }
    await prepare(() => input.api.agentTasks.prepareResumeJobLoop({
      goal: form.goal.trim(), resumeId,
      sources: form.sources.map((item) => ({
        provider: item.provider, sourceKey: item.sourceKey.trim(), company: item.company.trim(),
      })),
      applicationDomains: siteNames(form.applicationDomains),
      validDays: form.validDays,
    }));
  }
  return { ...task, form, canAdd: () => form.sources.length < MAX_COMPANIES, addSource, removeSource, review };
}

/** People paste whole addresses; only the name of the site counts. */
function siteNames(value: string): string[] {
  return [...new Set(value.split(/[\s,，;；、]+/u).filter(Boolean).map((item) => {
    try { return new URL(item.includes("://") ? item : `https://${item}`).hostname; }
    catch { return item; }
  }))];
}
