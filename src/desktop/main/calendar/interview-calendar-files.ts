import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { interviewCalendarEvent } from "../../../calendar/interview-calendar-event.js";
import { interviewIcs } from "../../../calendar/interview-ics.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import { hostLanguage } from "../host-language.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";
import type { ReminderSyncStore } from "../tracker/reminder-sync-store.js";
import { calendarDeepLink } from "./calendar-sync-service.js";

export interface InterviewFileRequest { applicationId: string; interviewId: string }

/** Calendar files (.ics) for interviews: they work on every system and with every calendar app. */
export class InterviewCalendarFiles {
  public constructor(
    /** Holds the one file handed to the calendar app, which reads it after this call ends. */
    private readonly directory: string,
    private readonly applications: Pick<ApplicationSyncStore, "getApplication">,
    private readonly interviews: Pick<InterviewSyncStore, "get">,
    private readonly reminders: Pick<ReminderSyncStore, "list">,
    /** Opens a file with its default app; resolves to a reason when there is none. */
    private readonly openPath: (path: string) => Promise<string>,
  ) {}

  public async build(input: InterviewFileRequest): Promise<{ name: string; content: string }> {
    const [application, interview, reminders] = await Promise.all([
      this.applications.getApplication(input.applicationId),
      this.interviews.get(input.interviewId), this.reminders.list(input.applicationId),
    ]);
    if (interview.applicationId !== input.applicationId) throw new Error("面试不属于当前投递");
    if (interview.status !== "scheduled") throw new Error("这场面试已取消或已完成，不需要加入日历");
    const draft = interviewCalendarEvent({
      application, interview, reminders, language: hostLanguage(),
      deepLink: calendarDeepLink(application.id, interview.id),
    });
    return {
      name: `${fileName(draft.title)}.ics`,
      content: interviewIcs({
        draft, interviewId: interview.id, createdAt: interview.createdAt, now: new Date(),
      }),
    };
  }

  public async open(input: InterviewFileRequest): Promise<void> {
    const file = await this.build(input);
    await this.clearAll();
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const path = join(this.directory, file.name);
    await writeFile(path, file.content, { encoding: "utf8", mode: 0o600 });
    if (await this.openPath(path)) {
      await this.clearAll();
      throw new Error("没有可以打开日历文件的应用，请改为保存文件");
    }
  }

  public async clearAll(): Promise<void> {
    await rm(this.directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Windows refuses these characters, and a name of more than about 200 characters. */
function fileName(title: string): string {
  const name = title.replace(/ · /gu, " - ").replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "-").trim();
  return [...name].slice(0, 100).join("").replace(/[. ]+$/u, "") || "interview";
}
