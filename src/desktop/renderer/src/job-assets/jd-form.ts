import type { JdFormInput } from "../../../../jd/library-types.js";
import { readJdTextHints, splitRequirementLines } from "../../../../jd/requirement-lines.js";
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
 * requirements only. A field someone typed in is never overwritten.
 */
export function fillFromText(form: JdFormModel, typed: ReadonlySet<JdFormField>): JdFormModel {
  const lines = splitRequirementLines(form.rawText);
  const found: Partial<JdFormModel> = {
    title: "", company: "", location: "", sourceUrl: "",
    ...readJdTextHints(form.rawText),
    required: lines.required.join("\n"), preferred: lines.preferred.join("\n"),
  };
  const next = { ...form };
  for (const [field, value] of Object.entries(found) as Array<[JdFormField, string]>) {
    if (!typed.has(field)) next[field] = value;
  }
  return next;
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
