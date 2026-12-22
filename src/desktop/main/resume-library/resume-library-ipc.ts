import type { IpcMain } from "electron";
import type { LibraryArchiveInput } from "../../shared/types.js";
import type { ResumeLibraryEntry } from "../../../resume/library/types.js";
import type { ResumeLibraryService } from "./resume-library-service.js";

type ServiceProvider = () => Promise<ResumeLibraryService>;

export function registerResumeLibraryIpc(
  ipcMain: IpcMain,
  getService: ServiceProvider,
  /** Adds what the list does not know itself, such as the job behind a resume. */
  describe: (entries: ResumeLibraryEntry[]) => Promise<ResumeLibraryEntry[]> = async (entries) => entries,
): void {
  ipcMain.handle("library:list", async () => {
    const svc = await getService();
    return describe(await svc.list());
  });

  ipcMain.handle("library:preview", async (_event, resumeId: string) => {
    if (!resumeId.trim()) throw new Error("缺少简历 ID");
    const svc = await getService();
    return svc.preview(resumeId);
  });

  ipcMain.handle("library:archive", async (_event, input: LibraryArchiveInput) => {
    const svc = await getService();
    return input.archive
      ? svc.archive(input.resumeId)
      : svc.unarchive(input.resumeId);
  });
}

export const LIBRARY_IPC_CHANNELS = [
  "library:list",
  "library:preview",
  "library:archive",
] as const;
