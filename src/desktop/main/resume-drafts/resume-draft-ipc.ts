import type { IpcMain } from "electron";

import { buildDraftPdfExportPayload } from "../../../resume/export/draft-export.js";
import { buildDraftSavePayload } from "../../../resume/save/draft-save.js";
import {
  deliveryManifestFor,
  parseDraftDeliveryInput,
  previewDetailFromDraft,
  rendererExportResult,
  type ResumeDraftDeliveryInput,
} from "./draft-delivery.js";
import { sha256, stableStringify } from "../../../resume/stable-snapshot.js";
import type {
  ResumeDraftDetail,
  ResumeDraftEditInput,
  ResumeDraftFitInput,
  ResumeDraftLineSpacingInput,
  ResumeDraftRestoreInput,
} from "../../shared/types.js";
import { sidebarDrafts } from "../job-assets/resume-targets.js";
import type { UserServices } from "../user-services.js";

export const RESUME_DRAFT_IPC_CHANNELS = [
  "resume-drafts:list",
  "resume-drafts:get",
  "resume-drafts:edit",
  "resume-drafts:set-line-spacing",
  "resume-drafts:fit-page",
  "resume-drafts:restore",
  "resume-drafts:accept",
  "resume-drafts:reject",
  "resume-drafts:export-pdf",
  "resume-drafts:save",
] as const;

export function registerResumeDraftIpc(
  ipcMain: IpcMain,
  servicesForCurrentUser: () => Promise<UserServices>,
): void {
  const saving = new Set<string>();
  const withDraftLock = <T>(
    artifactId: string,
    action: () => Promise<T>,
  ): Promise<T> => {
    if (saving.has(artifactId)) {
      throw new Error("当前简历正在执行其他操作，请稍候再试");
    }
    saving.add(artifactId);
    return action().finally(() => saving.delete(artifactId));
  };
  const withDraftOperationLock = <T>(
    artifactId: string,
    action: (current: UserServices) => Promise<T>,
  ): Promise<T> =>
    withDraftLock(artifactId, async () => {
      const current = await servicesForCurrentUser();
      return current.resumeDrafts.withArtifactOperationLock(
        artifactId,
        () => action(current),
      );
    });
  ipcMain.handle("resume-drafts:list", async () => {
    const current = await servicesForCurrentUser();
    return sidebarDrafts(await current.resumeDrafts.list(), current);
  });
  ipcMain.handle("resume-drafts:get", async (_event, artifactId: string) => {
    const current = await servicesForCurrentUser();
    return previewDetail(current, artifactId);
  });
  ipcMain.handle(
    "resume-drafts:edit",
    async (_event, input: ResumeDraftEditInput) =>
      withDraftOperationLock(input.artifactId, async (current) => {
        await current.resumeDraftEditing.edit(input);
        return previewDetail(current, input.artifactId);
      }),
  );
  ipcMain.handle(
    "resume-drafts:set-line-spacing",
    async (_event, input: ResumeDraftLineSpacingInput) =>
      withDraftOperationLock(input.artifactId, async (current) => {
        await current.resumeDraftEditing.setLineSpacing(input);
        return previewDetail(current, input.artifactId);
      }),
  );
  ipcMain.handle(
    "resume-drafts:fit-page",
    async (_event, input: ResumeDraftFitInput) =>
      withDraftOperationLock(input.artifactId, async (current) => {
        await current.resumeDraftEditing.fitToPage(input);
        return previewDetail(current, input.artifactId);
      }),
  );
  ipcMain.handle(
    "resume-drafts:restore",
    async (_event, input: ResumeDraftRestoreInput) =>
      withDraftOperationLock(input.artifactId, async (current) => {
        await current.resumeDraftEditing.restore(input);
        return previewDetail(current, input.artifactId);
      }),
  );
  ipcMain.handle("resume-drafts:accept", async (_event, artifactId: string) =>
    withDraftOperationLock(artifactId, async (current) => {
      await current.resumeDraftEditing.accept(artifactId);
      return previewDetail(current, artifactId);
    }),
  );
  ipcMain.handle("resume-drafts:reject", async (_event, artifactId: string) =>
    withDraftOperationLock(artifactId, async (current) => {
      await current.resumeDraftEditing.reject(artifactId);
      return previewDetail(current, artifactId);
    }),
  );
  ipcMain.handle(
    "resume-drafts:export-pdf",
    async (_event, rawInput: unknown) => {
      const input = parseDraftDeliveryInput(rawInput, "简历导出参数无效");
      return withDraftOperationLock(input.artifactId, async (current) => {
        const draft = await current.resumeDrafts.get(input.artifactId);
        const deliveryManifest = deliveryManifestFor(
          draft.workspace,
          "pdf",
          input.deliveryManifest,
        );
        const payload = buildDraftPdfExportPayload({
          draft,
          expectedRevision: input.expectedRevision,
          ...confirmed(input),
        });
        try {
          return rendererExportResult(await current.resumePdfExports.exportPdf({
            ...payload,
            deliveryManifest,
          }));
        } catch (error: unknown) {
          if (!await current.resumeDraftEditing.remeasure(input.artifactId)) throw error;
          return { status: "remeasured" as const };
        }
      });
    },
  );
  ipcMain.handle(
    "resume-drafts:save",
    async (_event, rawInput: unknown) => {
      const input = parseDraftDeliveryInput(rawInput, "简历保存参数无效");
      return withDraftOperationLock(input.artifactId, async (current) => {
        const draft = await current.resumeDrafts.get(input.artifactId);
        const deliveryManifest = deliveryManifestFor(
          draft.workspace,
          "save",
          input.deliveryManifest,
        );
        const payload = buildDraftSavePayload({
          draft,
          expectedRevision: input.expectedRevision,
          ...confirmed(input),
        });
        const deliveryPayload = { ...payload, deliveryManifest };
        const idempotencyKey = sha256(stableStringify({
          artifactId: input.artifactId,
          revision: input.expectedRevision,
          mode: payload.mode,
          resumeId: payload.resumeId ?? null,
        }));
        if (payload.mode === "new_resume") {
          await current.resumes.publishNew(deliveryPayload, idempotencyKey);
        } else {
          await current.resumes.publishExisting(deliveryPayload, idempotencyKey);
        }
        return previewDetail(current, input.artifactId);
      });
    },
  );
}

function confirmed(input: ResumeDraftDeliveryInput) {
  return input.confirmedShortfalls ? { confirmedShortfalls: input.confirmedShortfalls } : {};
}

async function previewDetail(
  current: UserServices,
  artifactId: string,
): Promise<ResumeDraftDetail> {
  return previewDetailFromDraft(await current.resumeDrafts.get(artifactId));
}
