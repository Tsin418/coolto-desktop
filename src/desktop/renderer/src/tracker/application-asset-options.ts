import type { ApplicationRecord, ApplicationReferenceOptions } from "../../../shared/types.js";
import type { DialogSelectOption } from "../components/dialog-select-types.js";
import { translate } from "../i18n/locale.js";
import { jobOptionLabel, resumeOptionLabel } from "../job-assets/job-repository-labels.js";
import type { ApplicationFormModel } from "./application-form.js";

const FILE = "file:";
type LinkedAssets = Pick<ApplicationRecord,
  "jdId" | "resumeId" | "resumeFileId" | "jdTitleSnapshot" | "resumeTitleSnapshot">;
type FileOption = NonNullable<ApplicationReferenceOptions["files"]>[number];

/** Library resumes and uploaded files share one list; the prefix tells them apart. */
export function resumeChoiceOf(form: Pick<ApplicationFormModel, "resumeId" | "resumeFileId">): string {
  return form.resumeFileId ? `${FILE}${form.resumeFileId}` : form.resumeId;
}

export function resumeFieldsOf(choice: string): Pick<ApplicationFormModel, "resumeId" | "resumeFileId"> {
  return choice.startsWith(FILE)
    ? { resumeId: "", resumeFileId: choice.slice(FILE.length) }
    : { resumeId: choice, resumeFileId: "" };
}

export function fileOptionLabel(file: Pick<FileOption, "title" | "type">): string {
  return `${file.title} · ${translate(file.type === "pdf" ? "原始简历（PDF）" : "原始简历（Word）")}`;
}

/**
 * The jobs an application can name. An archived or deleted one is listed only for the
 * application that already names it, so opening the form never loses the link.
 */
export function jdSelectOptions(
  references: ApplicationReferenceOptions, chosen: string, current?: LinkedAssets,
): DialogSelectOption[] {
  const options = references.jds.filter((item) => !item.archived || item.id === chosen)
    .map((item) => {
      const label = jobOptionLabel(item);
      return { value: item.id, label: item.archived ? `${label} · ${translate("已归档")}` : label };
    });
  return withDeleted(options, current?.jdId, current?.jdTitleSnapshot);
}

export function resumeSelectOptions(
  references: ApplicationReferenceOptions, current?: LinkedAssets,
): DialogSelectOption[] {
  const options = [
    ...references.resumes.map((item) => ({ value: item.id, label: resumeOptionLabel(item) })),
    ...(references.files ?? []).map((file) => ({ value: `${FILE}${file.id}`, label: fileOptionLabel(file) })),
  ];
  const linked = current && resumeChoiceOf({
    resumeId: current.resumeId ?? "", resumeFileId: current.resumeFileId ?? "",
  });
  return withDeleted(options, linked, current?.resumeTitleSnapshot);
}

function withDeleted(
  options: DialogSelectOption[], linked: string | null | undefined, title: string | null | undefined,
): DialogSelectOption[] {
  if (!linked || options.some((item) => item.value === linked)) return options;
  return [{ value: linked, label: [title, translate("已删除")].filter(Boolean).join(" · ") }, ...options];
}
