import { app, shell, type IpcMain } from "electron";
import { join } from "node:path";

import { createConfiguredModelDependencies } from "../../../agent/create-configured-dependencies.js";
import type { ApplyFactSource } from "../../../apply/apply-facts.js";
import type { ApplyResumeChoice } from "../../../apply/apply-types.js";
import { companyReferral } from "../../../apply/referral.js";
import { parseSelectedFile } from "../../../files/parse-selected-file.js";
import { verifyResumePdfIntegrity } from "../../../resume/export/pdf-integrity.js";
import type { ResumePdfCompiler } from "../../../resume/export/types.js";
import { mailDraftLink } from "../../shared/mail-draft-link.js";
import type { UserServices } from "../user-services-contract.js";
import {
  parseChoice, parseDelivery, parseExport, parseId, parseLink, parseMail, parseMessage, parseReplyMail, parseWrite,
} from "./apply-ipc-validation.js";
import { ApplyResumeExports } from "./apply-resume-exports.js";
import { ApplyService } from "./apply-service.js";
import { copyFileToClipboard } from "./copy-file-to-clipboard.js";

export const APPLY_IPC_CHANNELS = [
  "apply:get", "apply:save-message", "apply:save-choice", "apply:save-delivery", "apply:save-link", "apply:write", "apply:cancel-write",
  "apply:export-resume", "apply:show-export", "apply:copy-export", "apply:open-mail", "apply:open-reply-mail",
] as const;

type Services = Pick<UserServices, "applyDrafts" | "jds" | "profiles" | "experiences" | "resumes" | "deliveryResumeFiles" | "applications">;

export function registerApplyIpc(
  ipcMain: IpcMain, servicesForCurrentUser: () => Promise<Services>, compiler: ResumePdfCompiler,
  /** A text or a choice was saved; it is not part of the job, so no other notice says so. */
  changed: () => void = () => undefined,
): { service(): Promise<ApplyService>; exports: ApplyResumeExports } {
  const services = new WeakMap<Services["applyDrafts"], ApplyService>();
  const service = async (): Promise<ApplyService> => {
    const current = await servicesForCurrentUser();
    const known = services.get(current.applyDrafts) ?? createService(current);
    services.set(current.applyDrafts, known);
    return known;
  };
  const exports = new ApplyResumeExports({
    folder: applyFolder,
    version: async (resume) => versionOf(await servicesForCurrentUser(), resume),
    read: async (resume) => readResume(await servicesForCurrentUser(), resume, compiler),
    showInFolder: (path) => shell.showItemInFolder(path),
    copyFile: copyFileToClipboard,
  });
  ipcMain.handle("apply:get", async (_event, raw: unknown) => (await service()).get(parseId(raw)));
  ipcMain.handle("apply:save-message", async (_event, raw: unknown) => {
    const { jdId, way, message } = parseMessage(raw);
    await (await service()).saveMessage(jdId, way, message);
    changed();
  });
  ipcMain.handle("apply:save-choice", async (_event, raw: unknown) => {
    const { jdId, choice } = parseChoice(raw);
    await (await service()).saveChoice(jdId, choice);
    changed();
  });
  ipcMain.handle("apply:save-delivery", async (_event, raw: unknown) => {
    const { jdId, delivery } = parseDelivery(raw);
    await (await service()).saveDelivery(jdId, delivery);
  });
  ipcMain.handle("apply:save-link", async (_event, raw: unknown) => {
    const { jdId, link } = parseLink(raw);
    await (await service()).saveLink(jdId, link);
  });
  ipcMain.handle("apply:write", async (_event, raw: unknown) => (await service()).write(parseWrite(raw)));
  ipcMain.handle("apply:cancel-write", async (_event, raw: unknown) => (await service()).cancelWrite(parseId(raw)));
  ipcMain.handle("apply:export-resume", (_event, raw: unknown) => {
    const { jdId, resume, name } = parseExport(raw);
    return exports.save(jdId, resume, name);
  });
  ipcMain.handle("apply:show-export", (_event, raw: unknown) => exports.show(parseId(raw)));
  ipcMain.handle("apply:copy-export", (_event, raw: unknown) => exports.copy(parseId(raw)));
  ipcMain.handle("apply:open-mail", async (_event, raw: unknown) => {
    const { jdId, to, subject, body } = parseMail(raw);
    return (await service()).openMail(jdId, to, subject, body);
  });
  ipcMain.handle("apply:open-reply-mail", async (_event, raw: unknown) => {
    const { to, subject, body } = parseReplyMail(raw);
    const { url, withBody } = mailDraftLink(subject, body, to);
    await openMailProgram(url);
    return { withBody };
  });
  return { service, exports };
}

function createService(current: Services): ApplyService {
  // Once per start is enough: nobody can see the texts of a deleted job.
  const saved = current.jds.savedJobIds();
  if (saved) void current.applyDrafts.keepOnly(saved).catch(() => undefined);
  return new ApplyService({
    jd: (jdId) => current.jds.getJd(jdId),
    saveDelivery: (jdId, delivery) => current.jds.proposals.saveDelivery(jdId, delivery),
    saveLink: (jdId, link) => current.jds.proposals.saveLink(jdId, link),
    profile: () => current.profiles.getUserProfile(),
    experiences: (options) => current.experiences.searchExperiences(options),
    resumeText: (resume) => resumeText(current, resume),
    drafts: current.applyDrafts,
    referralBefore: async (company) =>
      companyReferral((await current.applications.listApplications({ limit: 500 })).items, company),
    model: () => createConfiguredModelDependencies({ modelId: "" }),
    openMail: openMailProgram,
  });
}

function openMailProgram(url: string): Promise<void> {
  return shell.openExternal(url).catch(() => {
    throw new Error("没能打开邮件程序。可以把收件人、标题和正文复制到网页邮箱里发送");
  });
}

function applyFolder(): string {
  const test = app.isPackaged ? undefined : process.env.COOLTO_QA_APPLY_FOLDER?.trim();
  return test || join(app.getPath("downloads"), "Coolto");
}

async function versionOf(services: Services, { kind, id }: ApplyResumeChoice): Promise<string> {
  return kind === "file" ? (await services.deliveryResumeFiles.get(id)).sha256
    : (await services.resumes.getResume(id)).contentHash;
}

async function readResume(services: Services, { kind, id }: ApplyResumeChoice, compiler: ResumePdfCompiler) {
  if (kind === "file") {
    const file = await services.deliveryResumeFiles.get(id);
    return { extension: `.${file.type}`, content: await services.deliveryResumeFiles.content(id) };
  }
  const { structured, qualityStatus } = await services.resumes.getResume(id);
  // The user saved a page that is not up to standard knowingly; it is still checked for missing text.
  const { pdf, result } = await compiler.compileForPdf(structured, undefined, false, true);
  if (!result.qualified && qualityStatus === "passed") throw new Error("这份简历现在排不成一页，请先在「资料」里打开它检查版面");
  await verifyResumePdfIntegrity(pdf, structured);
  return { extension: ".pdf", content: pdf };
}

async function resumeText(services: Services, { kind, id }: ApplyResumeChoice): Promise<ApplyFactSource> {
  if (kind === "library") {
    const { title, content } = await services.resumes.getResume(id);
    return { id, title, text: content };
  }
  const file = await services.deliveryResumeFiles.get(id);
  const { text } = await parseSelectedFile({
    metadata: { id, filename: file.originalFilename, type: file.type, sizeBytes: file.sizeBytes },
    content: Buffer.from(await services.deliveryResumeFiles.content(id)),
  });
  return { id, title: file.title, text };
}
