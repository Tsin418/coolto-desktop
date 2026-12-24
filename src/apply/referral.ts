/** Who referred the user, and the code: typed for a job, or known from applying to the same company. */
import type { ApplyDraft, ApplyReferral } from "./apply-types.js";

export interface ReferredRecord {
  companyName?: string;
  contact?: string | null;
  referralCode?: string | null;
  deliveryMethod?: string;
  createdAt?: string;
}

const nameOf = (company: string): string => company.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();

/** The latest record of this company that names a code, or a person who referred the user. */
export function companyReferral(records: readonly ReferredRecord[], company: string): ApplyReferral | undefined {
  const name = nameOf(company);
  if (!name) return undefined;
  // A contact of another way is a recruiter or a headhunter, not somebody who referred.
  const found = records.filter((record) => nameOf(record.companyName ?? "") === name &&
    (record.referralCode || (record.contact && record.deliveryMethod === "referral")))
    .sort((left, right) => (right.createdAt ?? "").localeCompare(left.createdAt ?? ""))[0];
  return found && {
    contact: found.deliveryMethod === "referral" ? found.contact ?? "" : "", code: found.referralCode ?? "",
  };
}

/**
 * What goes into the form and the record of one job: what was typed for it, and for a referral also
 * what is known from the company. Nothing for a job applied to another way with nothing typed.
 */
export function referralFor(
  draft: Pick<ApplyDraft, "way" | "referral">, known: ApplyReferral | undefined,
): ApplyReferral | undefined {
  const referral = draft.referral ?? (draft.way === "referral" ? known : undefined);
  return referral && (referral.contact.trim() || referral.code.trim())
    ? { contact: referral.contact.trim(), code: referral.code.trim() } : undefined;
}
