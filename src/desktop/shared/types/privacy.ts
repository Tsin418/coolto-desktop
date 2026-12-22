export interface PrivacyExportOptions {
  includeConversations: boolean;
  includeDrafts: boolean;
  includeTasks: boolean;
  /** Uploaded materials and original resumes, with their content. */
  includeFiles: boolean;
  passphrase: string;
}

export interface PrivacyExportResult {
  status: "exported" | "cancelled";
  fileName: string | null;
  /** Stored items that could not be read and are not in the file. */
  unreadable?: number;
}
export interface LocalClearResultView {
  status: "cleared" | "partial_failure" | "blocked";
  cleared: string[];
  failed: Array<{ scope: string; code: string }>;
}

export interface PrivacyDesktopApi {
  exportData(options: PrivacyExportOptions): Promise<PrivacyExportResult>;
}
