import { isCalendarEventMissing, type CalendarAdapter } from "../../../calendar/calendar-adapter.js";
import type {
  CalendarLink,
  CalendarLinkRepository,
  CalendarReleaseResult,
} from "../../../calendar/calendar-types.js";

/**
 * Lets go of system calendar events whose interview was deleted: removes the event when the
 * user wants that, and always drops the link, so none ever points at an interview that is gone.
 */
export class CalendarEventRelease {
  public constructor(
    private readonly adapter: CalendarAdapter,
    private readonly links: CalendarLinkRepository,
    private readonly interviewExists: (interviewId: string) => boolean,
  ) {}

  /** The application's interviews that have an event in the system calendar; `since`: written there after that time. */
  public async linkedInterviews(applicationId: string, since?: string): Promise<string[]> {
    return (await this.links.list())
      .filter((link) => link.applicationId === applicationId && (!since || Date.parse(link.updatedAt) >= Date.parse(since)))
      .map((link) => link.interviewId);
  }

  /** Touches only interviews that no longer exist, so a stale request can remove nothing else. */
  public async releaseDeleted(input: {
    applicationId: string; removeEvents: boolean;
  }): Promise<CalendarReleaseResult> {
    const links = (await this.links.list()).filter((link) =>
      link.applicationId === input.applicationId && !this.interviewExists(link.interviewId));
    const result: CalendarReleaseResult = { removed: 0, kept: 0 };
    const access = links.length > 0 && input.removeEvents ? await this.#access() : "none";
    for (const link of links) {
      if (access !== "none" && await this.#removeEvent(link, access)) result.removed += 1;
      else result.kept += 1;
      await this.links.remove(link.interviewId);
    }
    return result;
  }

  /** A delete cut short by a crash leaves a link behind; the next start of the app drops it. */
  public async dropStaleLinks(): Promise<void> {
    for (const link of await this.links.list()) {
      if (!this.interviewExists(link.interviewId)) await this.links.remove(link.interviewId);
    }
  }

  async #access(): Promise<"none" | "full" | "just_granted"> {
    try {
      const status = await this.adapter.authorizationStatus();
      if (status === "full_access") return "full";
      if (status !== "write_only" && status !== "not_determined") return "none";
      return await this.adapter.requestAccess("full_access") === "full_access"
        ? "just_granted" : "none";
    } catch {
      return "none";
    }
  }

  async #removeEvent(link: CalendarLink, access: "full" | "just_granted"): Promise<boolean> {
    try {
      await this.adapter.cancelEvent(link.eventIdentifier);
      return true;
    } catch (error) {
      // "Missing" right after the grant may only mean "not readable yet": say it is still there.
      return access === "full" && isCalendarEventMissing(error);
    }
  }
}
