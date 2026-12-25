/** Adds what a saved job lacks from the page that is open, and takes exactly that back. */
import type { JdRecord } from "../../../api/types.js";
import type { JdFormInput } from "../../../jd/library-types.js";
import type { JobPage } from "../../../jd/page/job-page-types.js";
import { usableJdSourceUrl } from "../../../jd/source.js";
import type { BrowserFilledField } from "../../shared/types/browser-jobs.js";
import type { JdProposalService } from "../jd-library/jd-proposal-service.js";

type Jobs = Pick<JdProposalService, "revise">;
const FIELDS: readonly BrowserFilledField[] = ["company", "sourceUrl", "location", "rawText"];
const empty = (value: unknown) => typeof value !== "string" || !value.trim();
/** An address that cannot be kept is not offered either. */
const found = (page: JobPage, field: BrowserFilledField) => field === "sourceUrl" ? usableJdSourceUrl(page.sourceUrl) : page[field];

export function missingFields(page: JobPage, saved: JdRecord): BrowserFilledField[] {
  return FIELDS.filter((field) => empty(saved[field]) && !empty(found(page, field)));
}

export class BrowserJobFill {
  #done: { jdId: string; before: Partial<JdFormInput>; added: Partial<JdFormInput> } | undefined;

  public async fill(jobs: Jobs, page: JobPage, jdId: string): Promise<{ title: string; filled: BrowserFilledField[] }> {
    const before: Record<string, unknown> = {};
    const added: Record<string, unknown> = {};
    const filled: BrowserFilledField[] = [];
    const { title } = await jobs.revise(jdId, (current) => {
      const add = (key: keyof JdFormInput, value: unknown) => { before[key] = current[key]; added[key] = value; };
      for (const field of FIELDS) {
        const value = found(page, field);
        if (!empty(current[field]) || empty(value)) continue;
        add(field, value);
        filled.push(field);
      }
      // A description brings its lines, but never replaces lines the job already has.
      if (filled.includes("rawText") && !current.required.length && !current.preferred.length) {
        add("required", page.required);
        add("preferred", page.preferred);
      }
      return added as Partial<JdFormInput>;
    });
    this.#done = { jdId, before: before as Partial<JdFormInput>, added: added as Partial<JdFormInput> };
    return { title, filled };
  }

  /** A field that was changed since stays as it is now. */
  public async undo(jobs: Jobs, jdId: string): Promise<{ title: string }> {
    const done = this.#done;
    if (done?.jdId !== jdId) throw new Error("这一步已经撤销过，或者不能再撤销了。");
    const result = await jobs.revise(jdId, (current) => Object.fromEntries(Object.entries(done.added)
      .filter(([key, value]) => JSON.stringify(current[key as keyof JdFormInput]) === JSON.stringify(value))
      .map(([key]) => [key, done.before[key as keyof JdFormInput]])));
    this.#done = undefined;
    return result;
  }
}
