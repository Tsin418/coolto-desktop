/** A file the user gave to the app. It is stored encrypted, so only a copy of it can be opened. */
export interface OriginalFileReference {
  kind: "delivery_resume" | "material";
  id: string;
}

export interface OriginalFilesDesktopApi {
  /** Asks where to put a copy; the name of the saved file, or null when the user cancelled. */
  saveCopy(file: OriginalFileReference): Promise<{ filename: string } | null>;
  /** Both are about the copy saved last, since the app was started. */
  openCopy(file: OriginalFileReference): Promise<void>;
  showCopy(file: OriginalFileReference): Promise<void>;
}
