import { reactive } from "vue";

import type { DesktopApi, JobRepositoryResume } from "../../../shared/types.js";
import { translateFormat } from "../i18n/locale.js";
import { resumeHostLabel } from "../resume-workspace/resume-host-label.js";
import { useJobSources } from "./use-job-sources.js";
import { useTaskProposal } from "./use-task-proposal.js";

export function useResumeJobLoopDialog(input: {
  api: DesktopApi;
  resume: JobRepositoryResume;
  started(taskId: string): void;
}) {
  const { prepare, fail, ...task } = useTaskProposal(input.api, input.started);
  const sources = useJobSources(input.api);
  const form = reactive({
    goal: translateFormat("用《{title}》找合适的岗位，填好申请等我提交", { title: resumeHostLabel(input.resume.entry.displayTitle) }),
    applicationDomains: "",
    validDays: 7,
  });

  async function review(): Promise<void> {
    const resumeId = input.resume.resumeId;
    if (!resumeId) return fail("请先保存这份简历，再用它自动找岗");
    if (!form.goal.trim()) return fail("请写下这个任务要做什么");
    task.error.value = undefined;
    const companies = await sources.settle();
    if (!companies) return;
    await prepare(() => input.api.agentTasks.prepareResumeJobLoop({
      goal: form.goal.trim(), resumeId,
      sources: companies.map(({ provider, sourceKey, company }) => ({ provider, sourceKey, company })),
      applicationDomains: [...new Set([...siteNames(form.applicationDomains), ...companies.flatMap(({ applyHosts }) => applyHosts)])],
      validDays: form.validDays,
    }));
  }
  return { ...task, form, sources, review };
}

/** People paste whole addresses; only the name of the site counts. */
function siteNames(value: string): string[] {
  return [...new Set(value.split(/[\s,，;；、]+/u).filter(Boolean).map((item) => {
    try { return new URL(item.includes("://") ? item : `https://${item}`).hostname; }
    catch { return item; }
  }))];
}
