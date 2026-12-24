export const RESTORE_KINDS = [
  "profile", "preference", "experience", "jd", "resume", "draft", "application",
  "interview", "note", "reminder", "conversation", "material", "delivery_file", "answer",
  "apply_draft", "followed_company", "job_search", "reminder_off",
] as const;
export type RestoreKind = typeof RESTORE_KINDS[number];

/** One kind of data in an export, compared with what this computer already has. */
export interface RestoreCount {
  kind: RestoreKind;
  /** Not here yet: added by the restore. */
  added: number;
  /** Already here (or its place is taken): left exactly as it is. */
  existing: number;
  /** Not readable as this kind of data: skipped. */
  invalid: number;
  /** New, but there is no free place for it here: skipped. */
  noRoom: number;
  /** The list on this computer cannot be read: `invalid` then says nothing about the export. */
  listUnreadable?: true;
}

export interface RestoreFileView {
  restoreId: string;
  fileName: string;
  sizeBytes: number;
  /** A backup of the material library alone, as older versions wrote it: open it with "". */
  noPassphrase?: true;
}

export interface RestorePreview {
  restoreId: string;
  exportedAt: string;
  counts: RestoreCount[];
  /** The data on this computer does not open: the restore first moves it aside, undeleted. */
  setAside: boolean;
}

export interface RestoreResult {
  counts: RestoreCount[];
  /** Why only a part was restored. The same file can be applied again. */
  incomplete?: string;
}

export interface DataRestoreDesktopApi {
  /** Opens the file picker; undefined when the user cancels it. */
  choose(): Promise<RestoreFileView | undefined>;
  open(input: { restoreId: string; passphrase: string }): Promise<RestorePreview>;
  apply(restoreId: string): Promise<RestoreResult>;
  cancel(restoreId: string): Promise<void>;
}
