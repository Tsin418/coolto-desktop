import type { WebContents } from "electron";

import type { ApplyReferral } from "../../../apply/apply-types.js";

export interface SavedJobOfPage { jdId: string; title: string; company: string; url: string | null; resume?: { id: string; title: string }; referral?: ApplyReferral }
export type JobOfPages = (trail: readonly string[]) => Promise<SavedJobOfPage | undefined>;

interface TypedAddresses {
  /** Places in the history of the tab that were opened by typing, with the address each one shows. */
  places: Map<number, string | undefined>;
  /** The place shown last. */
  at: number;
  /** The page itself is opening the next one, by a link or a script. */
  byPage: boolean;
}

const typedIn = new WeakMap<WebContents, TypedAddresses>();

/** Called before an address the user typed is opened: what was open until then did not lead to it. */
export function addressTyped(contents: WebContents | undefined): void {
  if (!contents || contents.isDestroyed()) return;
  const at = contents.navigationHistory.getActiveIndex();
  const typed = typedIn.get(contents) ?? watched(contents);
  typed.places.set(at + 1, undefined);
  Object.assign(typed, { at, byPage: false });
}

/** After stepping back, a link of the page there takes the place of the address that was typed. */
function watched(contents: WebContents): TypedAddresses {
  const typed: TypedAddresses = { places: new Map(), at: 0, byPage: false };
  const arrived = (): void => {
    const history = contents.navigationHistory;
    const [at, entries] = [history.getActiveIndex(), history.getAllEntries()];
    for (const place of typed.places.keys()) if (place >= entries.length) typed.places.delete(place);
    const url = entries[at]?.url;
    if (typed.places.has(at)) {
      // Stepping forward again shows the address that was typed, and nothing led to that one.
      if (typed.byPage && typed.at < at && typed.places.get(at) !== url) typed.places.delete(at);
      else typed.places.set(at, url);
    }
    Object.assign(typed, { at, byPage: false });
  };
  contents.on("will-navigate", () => { typed.byPage = true; });
  contents.on("did-navigate", arrived);
  contents.on("did-navigate-in-page", (_event, _url, isMainFrame) => {
    if (!isMainFrame) return;
    typed.byPage = true;
    arrived();
  });
  typedIn.set(contents, typed);
  return typed;
}

export function pageTrail(contents: WebContents | undefined, before: readonly string[] = []): string[] {
  if (!contents || contents.isDestroyed()) return [];
  const history = contents.navigationHistory;
  const at = history.getActiveIndex();
  const typed = [...typedIn.get(contents)?.places.keys() ?? []].filter((place) => place <= at);
  const own = history.getAllEntries().slice(Math.max(0, ...typed), at + 1).map(({ url }) => url).reverse();
  return [...own, ...(typed.length ? [] : before)].slice(0, 40);
}

export interface ResumeOfJob { id: string; title: string; jdId: string | null; status: string; updatedAt: string }

/** The resume made for this job; of several, the one changed last. */
export function resumeForJob(jdId: string, resumes: readonly ResumeOfJob[]): { id: string; title: string } | undefined {
  const latest = resumes.filter((resume) => resume.jdId === jdId && resume.status !== "archived")
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
  return latest && { id: latest.id, title: latest.title };
}
