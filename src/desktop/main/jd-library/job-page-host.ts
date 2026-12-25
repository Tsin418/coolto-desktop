/** The reading of job links for one main window, ended with it. */
import { app, type BrowserWindow } from "electron";

import type { JdSearchOptions, JdSearchResult } from "../../../api/types.js";

import { HiddenPageReader } from "./hidden-page-reader.js";
import { openHiddenPage } from "./hidden-page-window.js";
import { createJobPageReading, type JobPageReading } from "./job-page-reading.js";

type Library = () => Promise<{ jds: { listJds(options: JdSearchOptions): Promise<JdSearchResult> } }>;

export function createJobPageHost(window: BrowserWindow, services: Library): JobPageReading {
  const reading = createJobPageReading({
    hidden: new HiddenPageReader((slot) => openHiddenPage(slot)),
    saved: async () => (await (await services()).jds.listJds({ limit: 500, includeArchived: true })).items,
  });
  const stop = () => reading.stop();
  // No unseen window may keep the app running or slow down quitting.
  app.on("before-quit", stop);
  window.on("close", stop);
  window.once("closed", () => { stop(); app.removeListener("before-quit", stop); });
  return reading;
}
