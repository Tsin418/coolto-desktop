import type { JdWriter } from "../api/types.js";
import type {
  ActionExecutionContext,
  ActionExecutor,
} from "../approvals/executor-registry.js";
import type { JdSaveApprovalPayload } from "./types.js";
import { JdProposalStore } from "./proposal-store.js";
import { recordProductAction } from "../diagnostics/record-product-action.js";

/** What a card with several jobs reports; a card with one job reports that job itself. */
export interface SavedJobs {
  jobs: Array<{ proposalId: string; jdId: string; title: string }>;
  notSaved: string[];
}

export function createJdSaveExecutor(
  writer: JdWriter,
  proposalStore: JdProposalStore,
): ActionExecutor {
  return {
    execute: async (context) => {
      const jobs = readPayload(context.payload);
      return jobs.length === 1
        ? executeSave(jobs[0]!, context, writer, proposalStore)
        : saveChosen(jobs, context, writer, proposalStore);
    },
    reject: (context) => {
      // Without a decision the card only gave way to one that also shows the next job.
      if (!context.decision) return;
      const jobs = readPayload(context.payload);
      // An answer in the user's own words is about one of them; the others are still open.
      if (jobs.length > 1 && context.decision.type === "custom") return;
      for (const { proposalId } of jobs) proposalStore.clear(proposalId);
      recordProductAction("jd_import", "cancelled");
    },
  };
}

/** What was left unticked is declined. A job that cannot be saved does not stop the others. */
async function saveChosen(
  jobs: JdSaveApprovalPayload[],
  context: ActionExecutionContext,
  writer: JdWriter,
  proposalStore: JdProposalStore,
) {
  const ticked = tickedIds(context.decision);
  const chosen = ticked ? jobs.filter(({ proposalId }) => ticked.includes(proposalId)) : jobs;
  if (!chosen.length) throw new Error("请至少勾选一个要保存的岗位");
  for (const job of jobs) if (!chosen.includes(job)) proposalStore.clear(job.proposalId);
  const details: SavedJobs = { jobs: [], notSaved: [] };
  let problem: unknown;
  for (const job of chosen) {
    try {
      const { details: saved } = await executeSave(job, context, writer, proposalStore);
      details.jobs.push({ proposalId: job.proposalId, jdId: saved.jdId, title: saved.title });
    } catch (error) {
      problem ??= error;
      details.notSaved.push(job.title);
    }
  }
  if (!details.jobs.length) throw problem;
  const names = (titles: string[]) => titles.map((title) => `「${title}」`).join("");
  return {
    summary: `已保存到这台电脑的岗位：${names(details.jobs.map(({ title }) => title))}。` +
      (details.notSaved.length ? `没有保存成功的岗位：${names(details.notSaved)}。` : ""),
    details,
  };
}

async function executeSave(
  payload: JdSaveApprovalPayload,
  context: ActionExecutionContext,
  writer: JdWriter,
  proposalStore: JdProposalStore,
) {
  const jdRecord = await writer.createJd(
    {
      title: payload.title,
      rawText: payload.rawText,
      ...(payload.company ? { company: payload.company } : {}),
      ...(payload.targetRole ? { targetRole: payload.targetRole } : {}),
      sourceKind: payload.sourceKind,
      sourceUrl: payload.sourceUrl,
      ...(payload.location ? { location: payload.location } : {}),
      requirements: payload.requirements.map(({ text, category, importance, keywords, v2Importance, v2Category }) => ({
        text, category, importance, keywords,
        ...(v2Importance ? { v2Importance } : {}), ...(v2Category ? { v2Category } : {}),
      })),
      idempotencyKey: payload.idempotencyKey,
    },
    context.signal,
  );

  proposalStore.clear(payload.proposalId);
  recordProductAction("jd_import", "success", {
    requirementsCount: jdRecord.requirements.length,
    sourceKind: payload.sourceKind,
  });
  return {
    summary: `已保存岗位描述「${jdRecord.title}」到本机`,
    details: {
      jdId: jdRecord.id,
      title: jdRecord.title,
      requirementsCount: jdRecord.requirements.length,
      jdHash: jdRecord.jdHash,
      syncStatus: jdRecord.syncStatus ?? "pending",
    },
  };
}

/** The renderer sends what is ticked. Anything unreadable ticks nothing. */
function tickedIds(decision: ActionExecutionContext["decision"]): string[] | undefined {
  if (decision?.type !== "accept" || !decision.selection) return undefined;
  const { candidateIds } = decision.selection as { candidateIds?: unknown };
  return Array.isArray(candidateIds) ? candidateIds.filter((id) => typeof id === "string") : [];
}

function readPayload(payload: unknown): JdSaveApprovalPayload[] {
  const several = (payload as { jobs?: unknown } | null)?.jobs;
  return Array.isArray(several) ? several.map(readJob) : [readJob(payload)];
}

function readJob(payload: unknown): JdSaveApprovalPayload {
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof (payload as { proposalId?: unknown }).proposalId !== "string" ||
    typeof (payload as { rawText?: unknown }).rawText !== "string" ||
    typeof (payload as { title?: unknown }).title !== "string"
  ) {
    throw new Error("JD 保存审批 Payload 无效");
  }
  return structuredClone(payload as JdSaveApprovalPayload);
}
