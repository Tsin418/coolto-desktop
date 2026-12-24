import { createElectronApplyDrafts } from "../apply/electron-apply-drafts.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { createElectronAgentHarness } from "../agent-task/create-electron-agent-harness.js";
import { createElectronDeliveryResumeFiles } from "../delivery-resume-files/electron-delivery-resume-files.js";
import { FollowedCompanyRecords } from "../job-search/followed-company-records.js";
import { MaterialFileRepository } from "../material/material-file-repository.js";
import { createElectronResumeDraftRepository } from "../resume-drafts/electron-draft-repository.js";
import type { UserServices } from "../user-services-contract.js";
import type { ExportLocalReader } from "./data-export-service.js";
import { readLocalExportRecords, type LocalExportSources } from "./local-export-records.js";

export function createLocalExportReader(
  getServices: () => UserServices | undefined,
  getSyncStore: () => LocalSyncStore | undefined,
): ExportLocalReader {
  return {
    async read(options) {
      const selection = options ?? {
        apiBaseUrl: "",
        ownerId: "",
        includeConversations: true,
        includeDrafts: true,
        includeTasks: true,
      };
      if (!selection.ownerId || !selection.apiBaseUrl) throw new Error("导出缺少账号范围");
      const services = getServices();
      const open = services?.ownerId === selection.ownerId &&
        services.apiBaseUrl === selection.apiBaseUrl ? services : undefined;
      return readLocalExportRecords(
        { ...(open ? sourcesOf(open) : ownerSources(selection.apiBaseUrl, selection.ownerId)), syncStore: getSyncStore },
        selection,
      );
    },
  };
}

function sourcesOf(services: UserServices): Omit<LocalExportSources, "syncStore"> {
  return {
    drafts: () => services.resumeDrafts.listReusableDrafts(),
    tasks: () => services.agentHarness.tasks.list(),
    answers: () => services.agentHarness.answers.all(),
    applyDrafts: () => services.applyDrafts.all(),
    followedCompanies: () => new FollowedCompanyRecords(services.apiBaseUrl, services.ownerId).all(),
    jobSearch: () => new FollowedCompanyRecords(services.apiBaseUrl, services.ownerId).settings(),
    deliveryFiles: services.deliveryResumeFiles,
    materials: async () => services.material.ipc.repository,
  };
}

/** The services could not be opened: whatever each store can still give goes into the export. */
function ownerSources(apiBaseUrl: string, ownerId: string): Omit<LocalExportSources, "syncStore"> {
  const harness = () => createElectronAgentHarness(apiBaseUrl, ownerId);
  return {
    drafts: () => createElectronResumeDraftRepository(apiBaseUrl, ownerId).list(),
    tasks: async () => (await harness()).tasks.list(),
    answers: async () => (await harness()).answers.all(),
    applyDrafts: () => createElectronApplyDrafts(apiBaseUrl, ownerId).all(),
    followedCompanies: () => new FollowedCompanyRecords(apiBaseUrl, ownerId).all(),
    jobSearch: () => new FollowedCompanyRecords(apiBaseUrl, ownerId).settings(),
    deliveryFiles: createElectronDeliveryResumeFiles(apiBaseUrl, ownerId),
    materials: () => MaterialFileRepository.openForOwner(ownerId, apiBaseUrl),
  };
}
