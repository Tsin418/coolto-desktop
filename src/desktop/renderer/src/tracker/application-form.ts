import type {
  ApplicationCreateInput,
  ApplicationRecord,
  ApplicationUpdateInput,
} from "../../../shared/types.js";

export interface ApplicationFormModel {
  companyName: string;
  roleName: string;
  appliedAt: string;
  deliveryMethod: ApplicationCreateInput["deliveryMethod"];
  targetUrl: string;
  jdId: string;
  /** The resume that was sent: one from the library, or an uploaded original file. */
  resumeId: string;
  resumeFileId: string;
  companyBusiness: string;
  roleSummary: string;
  companyCulture: string;
  rejectionReason: string;
  contact: string;
  referralCode: string;
}

export function emptyApplicationForm(): ApplicationFormModel {
  return {
    companyName: "",
    roleName: "",
    appliedAt: localDateTime(new Date().toISOString()),
    deliveryMethod: "manual",
    targetUrl: "",
    jdId: "",
    resumeId: "",
    resumeFileId: "",
    companyBusiness: "",
    roleSummary: "",
    companyCulture: "",
    rejectionReason: "",
    contact: "",
    referralCode: "",
  };
}

export function prefilledApplicationForm(
  input?: Partial<ApplicationCreateInput>,
): ApplicationFormModel {
  const empty = emptyApplicationForm();
  return {
    ...empty,
    companyName: input?.companyName ?? empty.companyName,
    roleName: input?.roleName ?? empty.roleName,
    jdId: input?.jdId ?? empty.jdId,
    resumeId: input?.resumeId ?? empty.resumeId,
    resumeFileId: input?.resumeFileId ?? empty.resumeFileId,
    deliveryMethod: input?.deliveryMethod ?? empty.deliveryMethod,
    targetUrl: input?.targetUrl ?? empty.targetUrl,
    // A page that knows when and through whom it was sent says so.
    appliedAt: input?.appliedAt ? localDateTime(input.appliedAt) : empty.appliedAt,
    contact: input?.contact ?? empty.contact,
    referralCode: input?.referralCode ?? empty.referralCode,
  };
}

export function applicationFormOf(value: ApplicationRecord): ApplicationFormModel {
  return {
    companyName: value.companyName,
    roleName: value.roleName,
    appliedAt: value.appliedAt ? localDateTime(value.appliedAt) : "",
    deliveryMethod: value.deliveryMethod,
    targetUrl: value.targetUrl ?? "",
    jdId: value.jdId ?? "",
    resumeId: value.resumeId ?? "",
    resumeFileId: value.resumeFileId ?? "",
    companyBusiness: value.companyBusiness ?? "",
    roleSummary: value.roleSummary ?? "",
    companyCulture: value.companyCulture ?? "",
    rejectionReason: value.rejectionReason ?? "",
    contact: value.contact ?? "",
    referralCode: value.referralCode ?? "",
  };
}

export function toCreateInput(value: ApplicationFormModel): ApplicationCreateInput {
  return {
    companyName: value.companyName.trim(),
    roleName: value.roleName.trim(),
    appliedAt: iso(value.appliedAt),
    deliveryMethod: value.deliveryMethod,
    targetUrl: optional(value.targetUrl),
    jdId: optional(value.jdId),
    resumeId: optional(value.resumeId),
    resumeFileId: optional(value.resumeFileId),
    companyBusiness: optional(value.companyBusiness),
    roleSummary: optional(value.roleSummary),
    companyCulture: optional(value.companyCulture),
    contact: optional(value.contact),
    referralCode: optional(value.referralCode),
    pendingConfirmation: false,
    source: "manual",
  };
}

export function toUpdateInput(value: ApplicationFormModel): ApplicationUpdateInput {
  return {
    jdId: optional(value.jdId),
    resumeId: optional(value.resumeId),
    resumeFileId: optional(value.resumeFileId),
    companyName: value.companyName.trim(),
    roleName: value.roleName.trim(),
    deliveryMethod: value.deliveryMethod,
    targetUrl: optional(value.targetUrl),
    appliedAt: iso(value.appliedAt),
    pendingConfirmation: false,
    companyBusiness: optional(value.companyBusiness),
    roleSummary: optional(value.roleSummary),
    companyCulture: optional(value.companyCulture),
    rejectionReason: optional(value.rejectionReason),
    contact: optional(value.contact),
    referralCode: optional(value.referralCode),
  };
}

function optional(value: string): string | null {
  return value.trim() || null;
}

function iso(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

function localDateTime(value: string): string {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}
