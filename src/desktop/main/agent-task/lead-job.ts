import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { BrowserLeadV1 } from "../../../agent-task/browser-lead-types.js";
import type { JdFormInput } from "../../../jd/library-types.js";
import { MAX_JD_REQUIREMENT_LINES, splitRequirementLines } from "../../../jd/requirement-lines.js";
import type { SavedLeadView } from "../../shared/types.js";
import { MAX_JD_TEXT_LENGTH } from "../jd-library/jd-change-mapping.js";
import type { JdSyncStore } from "../jd-library/jd-sync-store.js";

/**
 * Saves a found job to the library, or finds the one already there. Pressing the button is the
 * user's confirmation; no model is asked.
 */
export async function saveLeadAsJob(
  harness: Pick<AgentHarnessServices, "leadDecisions">,
  jds: Pick<JdSyncStore, "getJd" | "proposals">,
  taskId: string,
  leadId: string,
): Promise<SavedLeadView> {
  const lead = await harness.leadDecisions.get(taskId, leadId);
  if (lead.savedJdId && await jds.getJd(lead.savedJdId).then(() => true, () => false)) {
    return { jdId: lead.savedJdId, outcome: "already_saved" };
  }
  const proposal = await jds.proposals.prepareCreate(leadForm(lead));
  const { duplicate } = proposal;
  // One company may offer the same title in two cities: only the same page or text is the same job.
  const same = duplicate && duplicate.reason !== "same_title_company";
  const jdId = same ? duplicate.jdId : (await jds.proposals.execute(proposal.id)).jdId;
  await harness.leadDecisions.setSavedJob(taskId, leadId, jdId);
  return { jdId, outcome: same ? "already_saved" : duplicate ? "saved_similar" : "saved" };
}

function leadForm(lead: BrowserLeadV1): JdFormInput {
  const rawText = lead.description.trim().slice(0, MAX_JD_TEXT_LENGTH) ||
    [lead.role, lead.company, lead.location].filter(Boolean).join("\n");
  const { required, preferred } = splitRequirementLines(rawText);
  return {
    title: short(lead.role), company: short(lead.company) || null, location: short(lead.location) || null,
    rawText, sourceUrl: lead.targetUrl,
    required: required.slice(0, MAX_JD_REQUIREMENT_LINES),
    preferred: preferred.slice(0, Math.max(0, MAX_JD_REQUIREMENT_LINES - required.length)),
  };
}

function short(value: string): string { return value.trim().slice(0, 300); }
