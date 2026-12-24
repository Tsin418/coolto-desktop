import { ref, watch } from "vue";

import { askAboutJob, type ChatJob, type JobStep } from "../chat/job-steps";
import type { QuickAction } from "../chat/quick-actions";
import { useJdMaintenance } from "../job-assets/use-jd-maintenance";
import { focusComposer } from "./focus-composer";
import type { AppShell } from "./use-app-shell";

/** What a job is picked for. */
export type JobPurpose = "match" | "generate" | "reference";

/** Choosing a job in the chat and going on with it there: next steps, quick entries, the message box. */
export function useChatJobs(shell: AppShell, apply: (jdId: string) => void) {
  /** The job the next message is about. */
  const job = ref<ChatJob>();
  const picking = ref<JobPurpose>();
  const noticeOpen = ref(false);
  const { jobAssets } = shell.desktopApi;
  const adding = useJdMaintenance({
    load: async () => undefined,
    show: (jdId) => { void take(jdId); },
    setError: () => undefined,
  });

  watch(() => shell.current.value?.id, () => { job.value = undefined; });

  /** A job that was just added is the next thing to talk about. */
  async function take(jdId: string): Promise<void> {
    const saved = (await jobAssets.get().catch(() => undefined))?.jds.find(({ id }) => id === jdId);
    if (!saved) return;
    job.value = { jdId, title: saved.title, company: saved.company };
    // The rest of a text with several jobs keeps the cursor in its own dialog.
    if (!adding.editing.value) await focusComposer();
  }

  function step(action: JobStep, target: ChatJob): void {
    if (action === "apply") { apply(target.jdId); return; }
    if (job.value?.jdId === target.jdId) job.value = undefined;
    askAboutJob(shell, action, target);
  }

  async function picked(target: ChatJob): Promise<void> {
    const purpose = picking.value;
    picking.value = undefined;
    if (purpose === "match" || purpose === "generate") { step(purpose, target); return; }
    job.value = target;
    await focusComposer();
  }

  function add(): void {
    picking.value = undefined;
    adding.openCreate();
  }

  function run(action: QuickAction): void {
    if (action === "add-job") add();
    else if (action === "notice") noticeOpen.value = true;
    else if (action === "record") record();
    else if (job.value) step(action, job.value);
    else picking.value = action;
  }

  function record(): void {
    const about = job.value;
    shell.openTracker();
    shell.trackerContext.value = {
      create: about ? { jdId: about.jdId, companyName: about.company ?? "", roleName: about.title } : {},
    };
  }

  return { job, picking, noticeOpen, adding, step, picked, add, run };
}
export type ChatJobs = ReturnType<typeof useChatJobs>;
