import type { DatabaseSync } from "node:sqlite";

/** Stands where the time is: the user wants no automatic reminders for this interview. */
const MUTED = "muted";

export class ReminderDeliveryStore {
  public constructor(private readonly database: DatabaseSync) {}

  public has(reminderId: string, remindAt: string): boolean {
    return Boolean(this.database.prepare(`
      SELECT 1 FROM reminder_delivery_receipts
      WHERE reminder_id = ? AND remind_at = ?
    `).get(reminderId, remindAt));
  }

  public record(reminderId: string, remindAt: string, deliveredAt: string): void {
    this.database.prepare(`
      INSERT OR IGNORE INTO reminder_delivery_receipts (
        reminder_id, remind_at, delivered_at
      ) VALUES (?, ?, ?)
    `).run(reminderId, remindAt, deliveredAt);
    this.database.prepare(`
      DELETE FROM reminder_delivery_receipts
      WHERE reminder_id = ? AND remind_at <> ?
    `).run(reminderId, remindAt);
  }
  public muted(): string[] {
    return this.database.prepare(
      "SELECT reminder_id AS id FROM reminder_delivery_receipts WHERE remind_at = ?",
    ).all(MUTED).map((row) => String(row.id));
  }

  public setMuted(interviewId: string, muted: boolean, now: string): void {
    if (muted) return this.record(interviewId, MUTED, now);
    this.database.prepare("DELETE FROM reminder_delivery_receipts WHERE reminder_id = ? AND remind_at = ?")
      .run(interviewId, MUTED);
  }
}
