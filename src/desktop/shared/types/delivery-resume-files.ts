export interface DeliveryResumeFileRenameInput {
  fileId: string;
  title: string;
  /** Left out, the note stays as it is; empty, it is removed. */
  note?: string;
}

/** The first page of a PDF, ready for an <img>. */
export interface DeliveryResumeFilePreview {
  dataUrl: string;
  pageCount: number;
}

export interface DeliveryResumeFileSelectInput {
  fileId: string;
}

export interface DeliveryResumeFilesDesktopApi {
  list(): Promise<import("../../../delivery-resume-files/types.js").DeliveryResumeFile[]>;
  importFile(): Promise<
    import("../../../delivery-resume-files/types.js").DeliveryResumeFile | undefined
  >;
  rename(input: DeliveryResumeFileRenameInput): Promise<
    import("../../../delivery-resume-files/types.js").DeliveryResumeFile
  >;
  select(input: DeliveryResumeFileSelectInput): Promise<
    import("../../../delivery-resume-files/types.js").DeliveryResumeFile
  >;
  delete(input: DeliveryResumeFileSelectInput): Promise<void>;
  /** Nothing for a Word file. */
  preview(input: DeliveryResumeFileSelectInput): Promise<DeliveryResumeFilePreview | undefined>;
  /** Its words without contact details; nothing for a scan. */
  text(input: DeliveryResumeFileSelectInput): Promise<string | undefined>;
}
