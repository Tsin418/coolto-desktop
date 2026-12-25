import type { BrowserWindow, IpcMain } from "electron";

import { jobSiteLinks } from "../../../job-search/job-sites.js";
import type { UserServicesResolver } from "../user-services.js";
import { scheduleChecks } from "./check-schedule.js";
import { createJobSearchService } from "./create-job-search-service.js";
import { addressInput, dismissInput, filterInput, idInput, idsInput, keepInput, queryInput, searchInput } from "./job-search-input.js";
import type { JobSearchService } from "./job-search-service.js";

export const JOB_SEARCH_IPC_CHANNELS = [
  "job-search:state", "job-search:search", "job-search:last", "job-search:sites", "job-search:detail", "job-search:save", "job-search:keep",
  "job-search:dismiss", "job-search:follow", "job-search:unfollow", "job-search:check", "job-search:set-company-filter",
  "job-search:set-watch", "job-search:seen", "job-search:board",
] as const;

export function registerJobSearchIpc(ipcMain: IpcMain, window: BrowserWindow, services: Pick<UserServicesResolver, "get" | "isOpen">) {
  let made: { owner: object; service: JobSearchService } | undefined;
  const send = (channel: string, value: unknown) => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send(channel, value);
  };
  const service = async (): Promise<JobSearchService> => {
    const owner = await services.get();
    if (made?.owner !== owner) {
      made = { owner, service: createJobSearchService(owner, () => services.isOpen(owner), (state) => send("job-search:changed", state)) };
    }
    return made.service;
  };
  ipcMain.handle("job-search:state", async () => (await service()).state());
  ipcMain.handle("job-search:search", async (_event, value: unknown) => {
    const { query, refresh } = searchInput(value);
    return (await service()).search(query, refresh, (result) => send("job-search:progress", result));
  });
  ipcMain.handle("job-search:last", async () => (await service()).last());
  ipcMain.handle("job-search:sites", (_event, value: unknown) => jobSiteLinks(queryInput(value)));
  ipcMain.handle("job-search:detail", async (_event, id: unknown) => (await service()).detail(idInput(id)));
  ipcMain.handle("job-search:save", async (_event, ids: unknown) => (await service()).save(idsInput(ids)));
  ipcMain.handle("job-search:keep", async (_event, value: unknown) => {
    const { jobIds, keep } = keepInput(value);
    return (await service()).keep(jobIds, keep);
  });
  ipcMain.handle("job-search:dismiss", async (_event, value: unknown) => {
    const { jobIds, dismissed } = dismissInput(value);
    return (await service()).dismiss(jobIds, dismissed);
  });
  ipcMain.handle("job-search:follow", async (_event, address: unknown) => (await service()).follow(addressInput(address)));
  ipcMain.handle("job-search:unfollow", async (_event, id: unknown) => (await service()).unfollow(idInput(id)));
  ipcMain.handle("job-search:check", async (_event, id: unknown) => (await service()).check(id === undefined ? undefined : idInput(id)));
  ipcMain.handle("job-search:set-company-filter", async (_event, value: unknown) => (await service()).setCompanyFilter(filterInput(value)));
  ipcMain.handle("job-search:set-watch", async (_event, watch: unknown) => {
    if (typeof watch !== "boolean") throw new Error("搜索条件无效");
    return (await service()).setWatch(watch);
  });
  ipcMain.handle("job-search:seen", async (_event, id: unknown) => (await service()).seen(idInput(id)));
  ipcMain.handle("job-search:board", async (_event, address: unknown) => (await service()).board(addressInput(address)));

  // Nothing is asked for a user who follows no company or switched the check off.
  scheduleChecks(window, () => { void service().then((current) => current.checkDue()).catch(() => undefined); });
  return { librarySaved: () => { void service().then((current) => current.librarySaved()).catch(() => undefined); } };
}
