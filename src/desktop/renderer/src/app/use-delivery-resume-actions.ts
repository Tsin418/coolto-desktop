import type { DeliveryResumeFile, JobRepositoryJd } from "@desktop/types";
import { plainPageTitle } from "../../../../browser/plain-page-title.js";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { labelled } from "../chat/request-label";
import { translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";

const USE_ORIGINAL =
  "请使用我的用户源文件《{file}》进行下一次岗位投递。这份文件可用于任何岗位；不要判断相关性，也不要生成、修改或复用其他简历。";
const USE_ORIGINAL_FOR_JOB =
  "请使用我的用户源文件《{file}》进行岗位“{job}”。这份文件可用于任何岗位；不要判断相关性，也不要生成、修改或复用其他简历。";

export function useDeliveryResumeActions(input: {
  openFile(fileId: string): void;
  openJobs(): void | Promise<void>;
  createChat(): Promise<boolean>;
  send(text: string): Promise<unknown>;
  setError(message: string): void;
}) {
  async function importDeliveryResumeFile(): Promise<void> {
    try {
      const file = await desktopApi.deliveryResumeFiles.importFile();
      if (file) input.openFile(file.id);
    } catch (error: unknown) {
      input.setError(desktopErrorMessage(error));
    }
  }

  async function startDeliveryResumeFile(
    file: DeliveryResumeFile,
    jd?: JobRepositoryJd,
  ): Promise<void> {
    try {
      if (!await input.createChat()) return;
      await desktopApi.deliveryResumeFiles.select({ fileId: file.id });
      await input.send(jd
        ? labelled(translateFormat(USE_ORIGINAL_FOR_JOB, { file: file.title, job: plainPageTitle(jd.title) }),
          { line: "用原件投递：{what}", doing: "去投递", company: jd.company, role: jd.title })
        : labelled(translateFormat(USE_ORIGINAL, { file: file.title }),
          { line: "用原件投递：{what}", doing: "去投递", what: file.title }));
    } catch (error: unknown) {
      input.setError(desktopErrorMessage(error));
    }
  }

  /** The file becomes the one to apply with; the user then chooses the job. */
  async function applyWithOriginal(fileId: string): Promise<void> {
    try {
      await desktopApi.deliveryResumeFiles.select({ fileId });
      await input.openJobs();
    } catch (error: unknown) {
      input.setError(desktopErrorMessage(error));
    }
  }

  return { applyWithOriginal, importDeliveryResumeFile, startDeliveryResumeFile };
}
