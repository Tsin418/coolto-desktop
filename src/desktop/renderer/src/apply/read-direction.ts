import { desktopApi } from "../lib/desktop-api";
import { jobDirection, NO_DIRECTION, type JobDirection } from "./apply-priority";

/** An unreadable profile only means that jobs are ordered without the user's wishes. */
export async function readDirection(): Promise<JobDirection> {
  try { return jobDirection(await desktopApi.profile.get()); }
  catch { return NO_DIRECTION; }
}
