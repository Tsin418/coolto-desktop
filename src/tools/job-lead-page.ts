import type { JobScoutLeadView } from "../job-scout/job-scout-controller.js";

/** A board can hold hundreds of postings of several KB; one result must leave room to work. */
const MAX_PAGE_CHARS = 40_000;
const DESCRIPTION_KEY_CHARS = '"description":,'.length;

export interface JobLeadPage {
  count: number;
  unevaluated: number;
  notShown: number;
  leads: Array<JobScoutLeadView | Omit<JobScoutLeadView, "description">>;
}

/**
 * Picks the leads one tool result can carry. Postings without a score come first with their
 * full text, so evaluating what is shown and listing again reaches every one of them. Scored
 * postings follow, best first, and lose only their text when there is no room for it.
 */
export function pageJobLeads(leads: readonly JobScoutLeadView[]): JobLeadPage {
  const open = leads.filter(needsEvaluation);
  const scored = leads.filter((lead) => !needsEvaluation(lead)).sort((a, b) =>
    Number(b.shortlisted) - Number(a.shortlisted) || (b.score ?? -1) - (a.score ?? -1));
  const shown: JobLeadPage["leads"] = [];
  let used = 0;
  const add = (lead: JobLeadPage["leads"][number]): boolean => {
    const size = JSON.stringify(lead).length;
    if (shown.length > 0 && used + size > MAX_PAGE_CHARS) return false;
    shown.push(lead);
    used += size;
    return true;
  };
  for (const lead of open) if (!add(lead)) break;
  if (shown.length === open.length) {
    for (const { description: _description, ...summary } of scored) if (!add(summary)) break;
    for (let index = open.length; index < shown.length; index += 1) {
      const lead = scored[index - open.length]!;
      const size = JSON.stringify(lead.description).length + DESCRIPTION_KEY_CHARS;
      if (used + size > MAX_PAGE_CHARS) break;
      shown[index] = lead;
      used += size;
    }
  }
  return {
    count: leads.length,
    unevaluated: open.length,
    notShown: leads.length - shown.length,
    leads: shown,
  };
}

export function jobLeadPageNote(page: JobLeadPage): string {
  return page.notShown === 0 ? "" :
    `本次因篇幅只列出 ${page.leads.length} / ${page.count} 个岗位，未评估的优先。` +
    "先用 record_job_lead_evaluation 逐个评估已列出的岗位，再调用 list_job_leads 读取其余岗位；" +
    "不得把未列出的岗位说成已看过。";
}

function needsEvaluation(lead: JobScoutLeadView): boolean {
  return lead.score === null && lead.state !== "closed";
}
