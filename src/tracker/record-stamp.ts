import type { ApplicationTrackerDetail } from "./child-types.js";
import type { ApplicationRecord } from "./types.js";

export interface StampSources {
  get(applicationId: string): Promise<Pick<ApplicationRecord, "updatedAt" | "status">>;
  detail(applicationId: string): Promise<ApplicationTrackerDetail>;
}

/**
 * Changes when the user, mail or the chat touched the application or something on it. Its own
 * time alone does not tell: an interview or a note added since leaves that as it was.
 */
export async function recordStamp(id: string, sources: StampSources): Promise<string> {
  const [application, detail] = await Promise.all([sources.get(id), sources.detail(id)]);
  const children = [...detail.interviews, ...detail.notes, ...detail.reminders]
    .map((item) => `${item.id}@${item.updatedAt}`).sort();
  return [application.updatedAt, application.status, ...children].join("|");
}
