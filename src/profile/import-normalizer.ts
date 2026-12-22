import {
  proposeResumeContactImport,
  RESUME_CONTACT_FIELD_ORDER,
} from "../resume/contracts/profile-import-contract.js";
import type {
  ResumeContactField,
  ResumeContactFields,
} from "../resume/contracts/profile-contact.js";
import type { ProfileImportField } from "./types.js";

export interface ParsedProfileImportField {
  value: string;
  confidence?: "high" | "low";
}

export type ParsedProfileImport = Partial<Record<
  ResumeContactField,
  ParsedProfileImportField
>>;

const WEB_FIELDS: ReadonlySet<ResumeContactField> = new Set(["linkedinUrl", "githubUrl", "personalWebsite"]);

/** A resume prints "github.com/name"; one such address made the whole import fail. */
function asPrinted(field: ResumeContactField, value: string | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  return WEB_FIELDS.has(field) && /^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?:[/?#]\S*)?$/u.test(text) ? `https://${text}` : text;
}

/** Normalizes only document-extracted fields; absent input can never clear a Profile value. */
export function normalizeProfileImport(
  current: ResumeContactFields,
  input: ParsedProfileImport,
): ProfileImportField[] {
  const parsed: ResumeContactFields = {
    fullName: null, phone: null, contactEmail: null, location: null,
    linkedinUrl: null, githubUrl: null, personalWebsite: null,
  };
  for (const field of RESUME_CONTACT_FIELD_ORDER) {
    parsed[field] = asPrinted(field, input[field]?.value);
  }
  return proposeResumeContactImport(current, parsed).map((field) => ({
    ...field,
    confidence: input[field.field]?.confidence ?? "high",
  }));
}
