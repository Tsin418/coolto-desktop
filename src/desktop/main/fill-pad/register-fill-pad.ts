/** Puts the fill window together with the data it reads. */
import { clipboard, type BrowserWindow, type IpcMain } from "electron";

import type { ExperienceSummary } from "../../../api/types.js";
import type { ApplyResumeChoice } from "../../shared/types/apply.js";
import type { JobRepositorySnapshot } from "../../../job-assets/repository-types.js";
import { listAnswers } from "../answers/answers-ipc.js";
import type { ApplyResumeExports } from "../apply/apply-resume-exports.js";
import type { ApplyService } from "../apply/apply-service.js";
import type { UserServices } from "../user-services-contract.js";
import { registerFillPadIpc } from "./fill-pad-ipc.js";
import { FillPadService, type FillPadSources } from "./fill-pad-service.js";
import { setFillPadHandle } from "./fill-pad-signal.js";
import { FillPadWindow } from "./fill-pad-window.js";

export function registerFillPad(ipc: IpcMain, main: BrowserWindow, input: {
  services(): Promise<UserServices>;
  snapshot(): Promise<JobRepositorySnapshot>;
  apply: { service(): Promise<ApplyService>; exports: ApplyResumeExports };
}): void {
  const service = new FillPadService(sourcesFor(input), (record) => {
    if (!main.isDestroyed()) main.webContents.send("fill-pad:recorded", record);
  });
  const pad = new FillPadWindow(main, () => service.clear());
  registerFillPadIpc(ipc, main, pad, service);
  setFillPadHandle(pad);
  // Electron grants every permission unless told otherwise. This window asks for none and gets none.
  const { session } = main.webContents;
  session.setPermissionRequestHandler((asking, _permission, answer) => answer(!pad.owns(asking)));
  session.setPermissionCheckHandler((asking) => !pad.owns(asking));
  // The main window may stay hidden in the tray; once it is gone the app is ending.
  main.once("closed", () => pad.close());
}

function sourcesFor(input: Parameters<typeof registerFillPad>[2]): FillPadSources {
  const current = input.services;
  return {
    profile: async () => (await current()).profiles.getUserProfile(),
    experiences: async () => {
      const store = (await current()).experiences;
      const all: ExperienceSummary[] = [];
      let cursor: string | undefined;
      do {
        const page = await store.searchExperiences({ limit: 500, ...(cursor ? { cursor } : {}) });
        all.push(...page.items);
        cursor = page.items.length ? page.nextCursor ?? undefined : undefined;
      } while (cursor && all.length < 2_000);
      return all;
    },
    answers: async () => listAnswers((await current()).agentHarness.answers),
    snapshot: input.snapshot,
    ready: async (jdId) => (await input.apply.service()).get(jdId),
    records: {
      prepareCreate: async (value) => (await current()).applicationProposals.prepareCreate(value),
      prepareDelete: async (id) => (await current()).applicationProposals.prepareDelete(id),
      execute: async (id) => (await current()).applicationProposals.execute(id) as Promise<{ id: string }>,
      get: async (id) => (await current()).applications.getApplication(id),
      exists: async (id) => (await current()).applications.exists(id),
      detail: async (id) => (await current()).trackerDetail.get(id),
    },
    copyResume: (jdId, resume, name) => copyResume(input.apply.exports, jdId, resume, name),
    writeText: (value) => clipboard.writeText(value),
  };
}

async function copyResume(exports: ApplyResumeExports, jdId: string, resume: ApplyResumeChoice, name: string) {
  const { filename } = await exports.save(jdId, resume, name);
  // Linux has no file on the clipboard; the folder opens instead.
  if (process.platform === "linux") await exports.show(jdId);
  else await exports.copy(jdId);
  return { filename, shown: process.platform === "linux" };
}
