import { JOB_BOARDS } from "../../../job-search/boards/index.js";
import { COMPANIES_CHECKED_ON, KNOWN_COMPANIES } from "../../../job-search/company-list.js";
import type { FollowedCompany } from "../../../job-search/followed-companies.js";
import type { SavedSearchState } from "../../../job-search/search-state.js";
import type { FoundJob } from "../../../job-search/types.js";
import type { FollowedCompanyView, FoundJobView, JobSearchState } from "../../shared/types.js";

export interface ViewContext {
  jdIdOf(url: string): string | null;
  dismissed: ReadonlySet<string>;
}

export function jobView(
  job: FoundJob, context: ViewContext, extra: { alsoOn?: string[]; unsureOfPlace?: boolean; isNew?: boolean } = {},
): FoundJobView {
  return {
    id: job.id, title: job.title, company: job.company, location: job.location, remote: job.remote, pay: job.pay,
    sourceId: job.source, sourceName: job.sourceName, alsoOn: extra.alsoOn ?? [], updatedAt: job.updatedAt, closesAt: job.closesAt,
    url: job.url, notice: job.notice, unsureOfPlace: extra.unsureOfPlace ?? false, isNew: extra.isNew ?? false,
    dismissed: context.dismissed.has(job.id), jdId: context.jdIdOf(job.url),
  };
}

export function stateView(state: SavedSearchState, context: ViewContext, checking: boolean): JobSearchState {
  const followed = new Set(state.companies.map(({ id }) => id));
  return {
    lastQuery: state.lastQuery, companyFilter: { ...state.companyFilter }, watch: state.watch, checking,
    companies: state.companies.map((company) => companyView(company, context)),
    knownCompaniesCheckedOn: COMPANIES_CHECKED_ON,
    knownCompanies: KNOWN_COMPANIES.map(({ name, provider, sourceKey, hiresIn }) => ({
      name, hiresIn, pageUrl: JOB_BOARDS[provider].pageUrl(sourceKey), followed: followed.has(`${provider}/${sourceKey}`),
    })),
  };
}

function companyView(company: FollowedCompany, context: ViewContext): FollowedCompanyView {
  const board = JOB_BOARDS[company.provider];
  const isNew = new Set(company.newIds);
  const jobs = company.jobs.map((job) => jobView(job, context, { isNew: isNew.has(job.id) }));
  return {
    id: company.id, company: company.company, system: board.name, pageUrl: board.pageUrl(company.sourceKey),
    checkedAt: company.checkedAt, problem: company.problem, open: company.open, jobs,
    newCount: jobs.filter((job) => job.isNew && !job.dismissed && !job.jdId).length,
  };
}
