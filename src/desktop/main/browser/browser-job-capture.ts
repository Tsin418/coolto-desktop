import type { JdRecord, JdSearchOptions, JdSearchResult } from "../../../api/types.js";
import type { PageSnapshot } from "../../../browser/types.js";
import { companyOfSite } from "../../../jd/company-of-site.js";
import { findDuplicateJd, jobUrlKey } from "../../../jd/duplicates.js";
import type { JdFormInput } from "../../../jd/library-types.js";
import type { JobPage } from "../../../jd/page/job-page-types.js";
import { jobsInOpenPage, type OpenPageJobs, type OpenPageLink, type PageLink } from "../../../jd/page/open-page.js";
import { needsAPerson, NoJobOnPageError } from "../../../jd/page/page-problem.js";
import { oneAtATime, saveJobLinks } from "../../../jd/page/save-job-links.js";
import type {
  BrowserPageJobsView, BrowserSaveJobInput, BrowserSaveJobResult, BrowserSaveJobsResult,
} from "../../shared/types/browser-jobs.js";
import type { JdProposalService } from "../jd-library/jd-proposal-service.js";
import { BrowserJobFill, missingFields } from "./browser-job-fill.js";

export interface JobLibrary {
  listJds(options: JdSearchOptions): Promise<JdSearchResult>;
  proposals: Pick<JdProposalService, "prepareCreate" | "prepareUpdate" | "execute" | "revise">;
}
export interface JobCapturePorts {
  readPage(): Promise<{ snapshot: PageSnapshot; links: PageLink[] }>;
  readLink(url: string): Promise<JobPage>;
  library(): Promise<JobLibrary>;
}

const PAGE_CHANGED = "页面已经换了，请再点一次「收下岗位」";

/**
 * Keeps the jobs of the page that is open in the browser. The page is read here and only what it is
 * about to be called goes to the toolbar; the click on save there is the confirmation.
 */
export class BrowserJobCapture {
  #reading: ({ id: string } & OpenPageJobs) | undefined;
  #count = 0;
  readonly #fill = new BrowserJobFill();
  /** The list of one click, which outlives the panel: what was saved of it and which sites refused. */
  #batch: { id: string; jobs: OpenPageJobs["jobs"]; mine: Set<string>; closed: Map<string, unknown> } | undefined;
  /** The panel can be closed and opened again while a long list is still being saved. */
  readonly #alone = oneAtATime();

  public constructor(private readonly ports: JobCapturePorts) {}

  public async read(): Promise<BrowserPageJobsView> {
    this.#reading = undefined;
    const id = `read-${++this.#count}`;
    const { snapshot, links } = await this.ports.readPage();
    const found = jobsInOpenPage(snapshot, links);
    const saved = await this.#saved();
    const remembered = found.job && !found.job.company ? companyOfSite(found.job.sourceUrl, saved, found.job.rawText) : null;
    const job = found.job && remembered ? { ...found.job, company: remembered, companyFrom: "saved" as const } : found.job;
    this.#reading = { id, ...found, ...(job ? { job } : {}) };
    const twin = job && savedJob(job, saved);
    const fills = job && twin ? missingFields(job, twin) : [];
    const known = new Set(saved.map((jd) => jobUrlKey(jd.sourceUrl)));
    return {
      readId: id,
      ...(job ? { job: {
        // The user may have corrected the names when saving, so only the missing ones come from the page.
        title: twin?.title || job.title, company: twin?.company || job.company, location: twin?.location || job.location,
        requirementLines: linesOf(job),
        ...(job.companyFrom && !twin?.company ? { companyFrom: job.companyFrom } : {}),
        ...(job.notice ? { notice: job.notice } : {}), ...(twin ? { saved: { jdId: twin.id, completes: saysMore(job, twin), ...(fills.length ? { fills } : {}) } } : {}),
      } } : {}),
      jobs: found.jobs.map((link) => ({
        url: link.url, title: link.title, ...(link.company ? { company: link.company } : {}), ...(link.location ? { location: link.location } : {}),
        facts: factsOnCard(link), saved: known.has(jobUrlKey(link.url)),
      })),
    };
  }

  public async saveJob(input: BrowserSaveJobInput): Promise<BrowserSaveJobResult> {
    const job = this.#reading?.id === input.readId ? this.#reading.job : undefined;
    if (!job) throw new Error(PAGE_CHANGED);
    if (input.fill) return this.#alone(() => this.#fillIn(job, input.fill!));
    return this.#alone(() => this.#keep(job, {
      title: input.title, company: input.company || null, location: input.location || null, sourceUrl: job.sourceUrl,
      rawText: job.rawText, required: job.required, preferred: job.preferred,
    }));
  }

  async #keep(job: JobPage, form: JdFormInput): Promise<BrowserSaveJobResult> {
    const { proposals } = await this.ports.library();
    const twin = savedJob(job, await this.#saved());
    if (twin && !saysMore(job, twin)) return { jdId: twin.id, title: twin.title, state: "known" };
    const prepared = twin ? await proposals.prepareUpdate(twin.id, form) : await proposals.prepareCreate(form, "browser");
    const { jdId, title } = await proposals.execute(prepared.id);
    return { jdId, title, state: twin ? "updated" : "saved" };
  }

  async #fillIn(job: JobPage, step: "missing" | "undo"): Promise<BrowserSaveJobResult> {
    const { proposals } = await this.ports.library();
    const twin = savedJob(job, await this.#saved());
    if (!twin) throw new Error(PAGE_CHANGED);
    if (step === "undo") return { jdId: twin.id, ...await this.#fill.undo(proposals, twin.id), state: "unfilled" };
    const { title, filled } = await this.#fill.fill(proposals, job, twin.id);
    return { jdId: twin.id, title, state: "filled", filled };
  }

  public async saveJobs({ readId, urls, fresh = true, again = false }: {
    /** `again`: the user asked for a retry, also after the page was read once more. */
    readId: string; urls: readonly string[]; fresh?: boolean; again?: boolean;
  }): Promise<BrowserSaveJobsResult> {
    if (fresh) {
      if (this.#reading?.id !== readId) throw new Error(PAGE_CHANGED);
      this.#batch = { id: readId, jobs: this.#reading.jobs, mine: new Set(), closed: new Map() };
    }
    if (this.#batch?.id !== readId) throw new Error(PAGE_CHANGED);
    const { jobs, mine, closed } = this.#batch;
    // The user may have signed in by now.
    if (again) closed.clear();
    const links = jobs.filter(({ url }) => urls.includes(url));
    const { proposals } = await this.ports.library();
    const onlyCard = new Set<string>();
    const results = await saveJobLinks(links, {
      read: async (url) => {
        const { host } = new URL(url);
        // A site that asks for a sign-in or a check is not asked again and again.
        if (closed.has(host)) throw closed.get(host);
        return this.ports.readLink(url).catch((error: unknown) => {
          // One page that stayed empty in the background says nothing about the others of its site.
          const onlyThisPage = error instanceof NoJobOnPageError && error.problem === "script";
          if (needsAPerson(error) && !onlyThisPage) closed.set(host, error);
          throw error;
        });
      },
      prepare: (form) => proposals.prepareCreate(form, "browser"),
      execute: (id) => proposals.execute(id),
      alone: this.#alone,
      mine,
      instead: (link, error) => {
        const card = links.find(({ url }) => url === link.url);
        if (!card?.card || !needsAPerson(error)) return undefined;
        onlyCard.add(link.url);
        return cardForm(card);
      },
    });
    const failed = results.find(({ state }) => state === "failed")?.reason;
    return {
      items: results.map(({ url, state }) => ({ url, state: state === "saved" && onlyCard.has(url) ? "card" as const : state })),
      ...(failed instanceof Error ? { reason: failed.message } : {}),
    };
  }

  async #saved(): Promise<JdRecord[]> {
    return (await (await this.ports.library()).listJds({ limit: 500, includeArchived: true })).items;
  }
}

/** The same posting, not merely one of the same name, nor one text that a site shows for two cities. */
function savedJob(job: JobPage, saved: readonly JdRecord[]): JdRecord | undefined {
  const twin = findDuplicateJd({ title: job.title, company: job.company || null, rawText: job.rawText, sourceUrl: job.sourceUrl }, saved);
  return twin && twin.reason !== "same_title_company" && twin.page !== "another" ? saved.find(({ id }) => id === twin.jdId) : undefined;
}

/** A card of a list has no requirements, and some pages describe a job in prose only. */
function saysMore(job: JobPage, saved: JdRecord): boolean {
  if (job.rawText.length <= saved.rawText.length) return false;
  return linesOf(job) > saved.requirements.length || (!saved.requirements.length && job.rawText.length >= saved.rawText.length * 2);
}

function linesOf({ required, preferred }: Pick<JobPage, "required" | "preferred">): number {
  return required.length + preferred.length;
}

function factsOnCard({ title, card, company, location }: OpenPageLink): string {
  // Some sites put the whole card on one line, which starts with the name shown before it.
  const rest = card.split("\n").map((line) => line.includes(title)
    ? line.replace(title, " ").split(/\s+/u).filter((word) => word !== company && word !== location).join(" ").trim() : line);
  return rest.filter((line) => line && line !== company && line !== location).join(" · ").slice(0, 120);
}

function cardForm({ title, company, location, url, card }: OpenPageLink): JdFormInput {
  const named = [title, ...(company && !card.includes(company) ? [company] : []), card].join("\n");
  return { title, company: company ?? null, location: location ?? null, sourceUrl: url, rawText: named, required: [], preferred: [] };
}
