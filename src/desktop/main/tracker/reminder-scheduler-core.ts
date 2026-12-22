import type { Reminder } from "../../../tracker/child-types.js";
import { reminderDueState } from "../../../tracker/reminder-schedule.js";

const MISSED_WINDOW_MS = 24 * 60 * 60 * 1_000;
// Reminders are scanned every 15 s, so a reminder shown within this grace
// period is on time; only one surfaced later (app closed, machine asleep) is
// labelled as missed.
const LATE_GRACE_MS = 60_000;
// Electron removes a collected notification from macOS Notification Center and
// drops its click events on Windows, so shown ones stay referenced until clicked.
// Not released on "close": Windows emits it on toast timeout while the toast is
// still clickable in Action Center. Bounded so unclicked ones cannot pile up.
const MAX_RETAINED_NOTIFICATIONS = 50;

export interface ReminderSchedulerStore {
  list(): Promise<Reminder[]>;
  markDelivered(id: string, deliveredAt: string): Promise<Reminder>;
}

export interface ReminderDeliveryLedger {
  hasReminderDelivery(id: string, remindAt: string): boolean;
  recordReminderDelivery(id: string, remindAt: string, deliveredAt: string): void;
  getEntity(type: "application", id: string): { operation: "upsert" | "delete" } | undefined;
}

export interface ReminderNotificationPort {
  once(event: "show", listener: () => void): unknown;
  once(event: "failed", listener: (_event: unknown, error: string) => void): unknown;
  once(event: "click", listener: () => void): unknown;
  show(): void;
}

export interface ReminderWindowPort {
  isDestroyed?(): boolean;
  isMinimized(): boolean;
  restore(): void;
  show(): void;
  focus(): void;
}

export class ReminderSchedulerCore {
  readonly #active = new Set<string>();
  readonly #retained = new Set<ReminderNotificationPort>();
  #disposed = false;

  public constructor(
    private readonly reminders: ReminderSchedulerStore,
    private readonly ledger: ReminderDeliveryLedger,
    private readonly window: ReminderWindowPort,
    private readonly createNotification: (
      reminder: Reminder, missed: boolean,
    ) => ReminderNotificationPort,
    private readonly now: () => Date = () => new Date(),
    /** Shows the reminder's application once its notification brought the window up. */
    private readonly open: (reminder: Reminder) => void = () => undefined,
  ) {}

  public async scan(): Promise<void> {
    if (this.#disposed) return;
    const now = this.now();
    const reminders = await this.reminders.list().catch(() => []);
    for (const reminder of reminders) {
      if (this.#eligible(reminder, now)) this.#show(reminder, now);
    }
  }

  public dispose(): void {
    this.#disposed = true;
    this.#active.clear();
    this.#retained.clear();
  }

  #eligible(reminder: Reminder, now: Date): boolean {
    if (reminder.status !== "scheduled" || reminder.syncStatus === "conflict" ||
      reminder.syncStatus === "failed") return false;
    if (this.ledger.getEntity("application", reminder.applicationId)?.operation !== "upsert") {
      return false;
    }
    return reminderDueState(reminder.remindAt, now, MISSED_WINDOW_MS) === "due" &&
      !this.ledger.hasReminderDelivery(reminder.id, reminder.remindAt) &&
      !this.#active.has(this.#key(reminder));
  }

  #show(reminder: Reminder, now: Date): void {
    const key = this.#key(reminder);
    this.#active.add(key);
    // One set for a time already past is shown right away; nobody missed it.
    const due = Math.max(Date.parse(reminder.remindAt), Date.parse(reminder.updatedAt));
    const notification = this.createNotification(
      reminder, now.getTime() - due > LATE_GRACE_MS,
    );
    this.#retain(notification);
    const release = (): void => { this.#retained.delete(notification); };
    notification.once("show", () => this.#delivered(reminder, key));
    notification.once("failed", () => {
      this.#active.delete(key);
      release();
    });
    notification.once("click", () => {
      release();
      // It stays in the notification centre after its window was closed (macOS).
      if (this.window.isDestroyed?.()) return;
      if (this.window.isMinimized()) this.window.restore();
      this.window.show();
      this.window.focus();
      this.open(reminder);
    });
    notification.show();
  }

  #delivered(reminder: Reminder, key: string): void {
    const deliveredAt = this.now().toISOString();
    try {
      this.ledger.recordReminderDelivery(reminder.id, reminder.remindAt, deliveredAt);
    } catch (error: unknown) {
      // The system reports it later; by then the window and its data may be closed.
      if (!this.#disposed) throw error;
      return;
    }
    this.#active.delete(key);
    void this.reminders.markDelivered(reminder.id, deliveredAt).catch(() => undefined);
  }

  #retain(notification: ReminderNotificationPort): void {
    this.#retained.add(notification);
    for (const oldest of this.#retained) {
      if (this.#retained.size <= MAX_RETAINED_NOTIFICATIONS) break;
      this.#retained.delete(oldest);
    }
  }

  #key(reminder: Reminder): string { return `${reminder.id}\0${reminder.remindAt}`; }
}
