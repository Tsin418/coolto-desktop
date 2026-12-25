import type { JdFormInput } from "../../../../jd/library-types.js";
import { readJdTextHints, splitRequirementLines } from "../../../../jd/requirement-lines.js";
import type { JobPage } from "../../../../jd/page/job-page-types.js";
import { splitPostings, type PostingPart } from "../../../../jd/several-postings.js";
import type { JobRepositoryJd } from "../../../../job-assets/repository-types.js";

/** What the dialog holds while someone types; the two lists are one requirement per line. */
export interface JdFormModel {
  rawText: string;
  title: string;
  company: string;
  location: string;
  sourceUrl: string;
  required: string;
  preferred: string;
}
export type JdFormField = keyof JdFormModel;

export function emptyJdForm(): JdFormModel {
  return { rawText: "", title: "", company: "", location: "", sourceUrl: "", required: "", preferred: "" };
}

export function jdFormOf(jd: JobRepositoryJd): JdFormModel {
  const text = (required: boolean) => jd.requirements
    .filter((item) => (item.v2Importance ? item.v2Importance === "must_have" : item.importance === "high") === required)
    .map((item) => item.text.replace(/\s*\n\s*/gu, " ").trim()).join("\n");
  return {
    rawText: jd.rawText, title: jd.title, company: jd.company ?? "",
    location: jd.location ?? "", sourceUrl: jd.sourceUrl ?? "",
    required: text(true), preferred: text(false),
  };
}

/**
 * The pasted text fills in the fields nobody has typed in, labelled values and listed
 * requirements only. A field someone typed in is never overwritten. The requirements of several
 * jobs are not mixed into one: they stay empty until one of the jobs is chosen.
 */
export function fillFromText(
  form: JdFormModel, typed: ReadonlySet<JdFormField>, parts: readonly PostingPart[] = splitPostings(form.rawText),
): JdFormModel {
  const lines = parts.length ? { required: [], preferred: [] } : splitRequirementLines(form.rawText);
  const found: Partial<JdFormModel> = {
    title: "", company: "", location: "", sourceUrl: "",
    ...(parts.length ? sharedHints(parts) : readJdTextHints(form.rawText)),
    required: lines.required.join("\n"), preferred: lines.preferred.join("\n"),
  };
  const next = { ...form };
  for (const [field, value] of Object.entries(found) as Array<[JdFormField, string]>) {
    if (!typed.has(field)) next[field] = value;
  }
  return next;
}

/** What every one of several jobs says alike; anything else would be one job's in another's name. */
function sharedHints(parts: readonly PostingPart[]): Partial<JdFormModel> {
  const [first, ...others] = parts.map((part) => readJdTextHints(part.text));
  return Object.fromEntries((["company", "location", "sourceUrl"] as const).flatMap((field) =>
    first?.[field] && others.every((other) => other[field] === first[field]) ? [[field, first[field]]] : []));
}

/** The form for one of several jobs in a text. */
export function jdFormOfPart(part: PostingPart, sourceUrl: string): JdFormModel {
  const form = fillFromText({ ...emptyJdForm(), rawText: part.text }, new Set(), []);
  return { ...form, title: part.title, sourceUrl: form.sourceUrl || sourceUrl };
}

/** One of several jobs, with what the user corrected in it. */
export interface ListedPart extends PostingPart { form?: JdFormModel }

/** What a listed job will be saved with. */
export function formOfListed(part: ListedPart): JdFormModel {
  return part.form ?? jdFormOfPart(part, part.sourceUrl ?? "");
}

export function jdFormOfPage(page: JobPage): JdFormModel {
  return {
    rawText: page.rawText, title: page.title, company: page.company, location: page.location, sourceUrl: page.sourceUrl,
    required: page.required.join("\n"), preferred: page.preferred.join("\n"),
  };
}

/** The link to read when the form holds nothing but a link, typed or pasted into either field. */
export function linkToRead(form: JdFormModel): string | undefined {
  const text = form.rawText.trim();
  const link = text || form.sourceUrl.trim();
  if (!/^(?:https?:\/\/)?[^\s/:]+\.[^\s]+$/iu.test(link) || link.length > 4096 || /@/u.test(link.split("/")[0]!)) return undefined;
  return /^https?:/iu.test(link) ? link : `https://${link}`;
}

export function requirementCount(form: JdFormModel): number {
  return listOf(form.required).length + listOf(form.preferred).length;
}

export function toJdFormInput(form: JdFormModel): JdFormInput {
  return {
    title: form.title.trim(), rawText: form.rawText,
    company: form.company.trim() || null, location: form.location.trim() || null,
    sourceUrl: form.sourceUrl.trim() || null,
    required: listOf(form.required), preferred: listOf(form.preferred),
  };
}

function listOf(value: string): string[] {
  return value.split("\n").map((line) => line.trim()).filter(Boolean);
}
