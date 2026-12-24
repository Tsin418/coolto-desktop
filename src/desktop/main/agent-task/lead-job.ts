import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { BrowserLeadV1 } from "../../../agent-task/browser-lead-types.js";
import { findDuplicateJd } from "../../../jd/duplicates.js";
import type { JdDuplicate, JdFormInput } from "../../../jd/library-types.js";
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
  jds: Pick<JdSyncStore, "getJd" | "listJds" | "proposals">,
  taskId: string,
  leadId: string,
): Promise<SavedLeadView> {
  const lead = await harness.leadDecisions.get(taskId, leadId);
  if (lead.savedJdId && await jds.getJd(lead.savedJdId).then(() => true, () => false)) {
    return { jdId: lead.savedJdId, outcome: "already_saved" };
  }
  const proposal = await jds.proposals.prepareCreate(leadForm(lead));
  const { duplicate } = proposal;
  const known = duplicate && await sameJob(jds, lead, duplicate);
  const jdId = known ?? (await jds.proposals.execute(proposal.id)).jdId;
  await harness.leadDecisions.setSavedJob(taskId, leadId, jdId);
  return { jdId, outcome: known ? "already_saved" : duplicate ? "saved_similar" : "saved" };
}

/** The saved job this one is, not just resembles: applying opens the page of the saved one. */
async function sameJob(
  jds: Pick<JdSyncStore, "listJds">, lead: BrowserLeadV1, duplicate: JdDuplicate,
): Promise<string | null> {
  if (duplicate.reason === "same_title_company") return null;
  if (duplicate.reason === "same_url") return duplicate.jdId;
  const { items } = await jds.listJds({ limit: 500, includeArchived: true });
  const page = findDuplicateJd({ title: "", company: null, rawText: "", sourceUrl: lead.targetUrl }, items);
  if (page) return page.jdId;
  // A company posts one text once per city, each on a page of its own.
  const saved = items.find((jd) => jd.id === duplicate.jdId)?.sourceUrl;
  return saved && URL.canParse(saved) && new URL(saved).host === new URL(lead.targetUrl).host ? null : duplicate.jdId;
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
