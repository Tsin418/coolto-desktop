import { setTimeout as delay } from "node:timers/promises";

import type { FieldWriteOutcome } from "../../../browser/types.js";
import type { BrowserFillLog } from "./browser-fill-log.js";
import { fillPageField, selectPageOption, setPageChecked, type WriteFieldMeta } from "./browser-content-writer.js";
import type { BrowserFieldNames } from "./browser-field-state.js";
import { answeredByUser, LeftAnswerError } from "./browser-left-notes.js";
import type { ListPickerHost } from "./browser-list-picker.js";
import { readExactFieldValue } from "./browser-live-values.js";
import type { BrowserMissedFields } from "./browser-missed-fields.js";
import { urlOf, type BrowserPageClick } from "./browser-page-click.js";
import type { ActiveTabContext } from "./browser-page-operator-ports.js";
import { decidesNow } from "./browser-safe-answers.js";
import { sendGuardOf } from "./browser-send-guard.js";
import { assertNothingPrivate, assertNotUserOnlyField } from "./browser-user-only-fields.js";
import { actOnWhatWasSeen } from "./browser-write-result.js";

export interface PageWriteDeps {
  clicks: BrowserPageClick;
  fillLog: BrowserFillLog;
  missed: BrowserMissedFields;
  names: BrowserFieldNames;
  /** The tab that may be written to; throws when writing was not allowed or has ended. */
  requireGranted(): ActiveTabContext;
  /** The same for one field: also refuses what only the user may answer. `label`: what it is called now. */
  requireField(fillId: string): Promise<{ ctx: ActiveTabContext; label?: string | undefined }>;
  onWritten(tabId: string): void;
  /** Writing was allowed by the click on "fill in this form", not on a card that named a change. */
  oneFill?(): boolean;
}

/** A list that a page looks up on its server takes a while; the user should not wait longer than this for the check. */
const SETTLES_MS = 5_000;

type EntryCheck = ListPickerHost["check"];

/** Puts answers into the fields of a page and notes them for the review. */
export class BrowserPageWrites {
  #running: Promise<unknown> | undefined;

  public constructor(private readonly deps: PageWriteDeps) {}

  /** Until the write that is under way is on the list or has failed. Undefined when there is none. */
  public settled(): Promise<unknown> | undefined { return this.#running && Promise.race([this.#running, delay(SETTLES_MS)]); }

  #track<T>(write: Promise<T>): Promise<T> {
    const running = this.#running = write.catch(() => undefined).then(() => { if (this.#running === running) this.#running = undefined; });
    return write;
  }

  public fill(fillId: string, value: string): Promise<FieldWriteOutcome> {
    assertNothingPrivate(value);
    // A last line break says nothing, and some pages send on it.
    const text = value.replace(/[\r\n]+$/u, "");
    return this.#track(this.#answer(fillId, (ctx, label) => fillPageField(ctx.webContents, fillId, text, this.#entryCheck(ctx, label), label), text));
  }

  public select(fillId: string, value: string): Promise<FieldWriteOutcome> {
    assertNothingPrivate(value);
    return this.#track(this.#answer(fillId, async (ctx, label) => {
      if (decidesNow(label ?? "")) throw new LeftAnswerError("这一项要由用户自己决定");
      await this.deps.clicks.assertChoosesOnly(ctx, fillId, label ?? "");
      return selectPageOption(ctx.webContents, fillId, value, this.#entryCheck(ctx, label), label);
    }));
  }

  /** A text the page cut, or one that stands under another question by now, is worse than none. */
  public async takeBack(fillId: string): Promise<void> {
    const { tabId, webContents } = this.deps.requireGranted();
    const written = this.deps.fillLog.list(tabId).find((record) => record.fillId === fillId);
    if (!written) return;
    await sendGuardOf(webContents).arm("write");
    await fillPageField(webContents, fillId, written.valueBefore).catch((error: Error) => {
      // A box that is gone has taken its text along.
      if (!/element_not_found/u.test(error.message)) throw error;
    });
    this.deps.fillLog.forget(fillId, tabId);
  }

  public async check(fillId: string, checked: boolean): Promise<FieldWriteOutcome> {
    const look = async () => {
      const { ctx } = await this.#field(fillId);
      // Any element can call itself a checkbox; this one is pressed like a button.
      return { ctx, seen: await this.deps.clicks.assertAllowed(ctx, fillId, checked ? "tick" : "untick") };
    };
    const first = await look();
    return this.#track(this.#write(fillId, first.ctx, null, () => actOnWhatWasSeen(first, look,
      ({ ctx, seen }) => setPageChecked(ctx.webContents, fillId, checked, seen)), "answer"));
  }

  async #answer(
    fillId: string, write: (ctx: ActiveTabContext, label: string | undefined) => Promise<WriteFieldMeta>, text?: string,
  ): Promise<FieldWriteOutcome> {
    const look = () => this.#field(fillId);
    const first = await look();
    const valueBefore = await readExactFieldValue(first.ctx.webContents, fillId);
    if (text !== undefined) this.#assertNotTheirs(fillId, first, valueBefore ?? "", text);
    return this.#write(fillId, first.ctx, valueBefore, () => actOnWhatWasSeen(first, look, async ({ ctx, label }) => {
      try { return await write(ctx, label); } catch (error) {
        // An entry of its list is gone with the list, and a native one is never on the page: the field is what the user finds.
        if (!(error instanceof LeftAnswerError) || error.told) throw error;
        throw await this.deps.clicks.leaveField(ctx, fillId, label ?? "", error.why);
      }
    }));
  }

  /** What the user has chosen after being asked stays, whoever could have chosen it. */
  async #field(fillId: string): ReturnType<typeof this.deps.requireField> {
    const field = await this.deps.requireField(fillId);
    if (this.deps.missed.isAnswered(field.ctx.tabId, fillId)) throw answeredByUser();
    return field;
  }

  /** "Fill in this form" is about what is still missing: what the user, or the site, put there stays. */
  #assertNotTheirs(fillId: string, { ctx: { tabId }, label = "" }: { ctx: ActiveTabContext; label?: string | undefined }, held: string, text: string): void {
    const kept = held.trim();
    // A dial code alone is what the site put there; a number that brings its own code may take its place.
    if (!this.deps.oneFill?.() || !kept || (/^\+\d{1,4}$/u.test(kept) && text.startsWith("+")) || text.includes(kept) || this.deps.fillLog.has(fillId, tabId)) return;
    this.deps.missed.kept(tabId, fillId, label, kept);
    throw new Error("这一项已经有内容，不是这次填的，没有改动。和我的资料不一致时，把这一项和两边的内容告诉用户，由用户决定。");
  }

  /** Runs the write, during which the page may send nothing, and notes what it left behind. */
  async #write(
    fillId: string, ctx: ActiveTabContext, exactBefore: string | null, write: () => Promise<WriteFieldMeta>, mode: "write" | "answer" = "write",
  ): Promise<FieldWriteOutcome> {
    const guard = sendGuardOf(ctx.webContents);
    await guard.arm(mode);
    const meta = await this.deps.missed.watch(ctx, fillId, write);
    // There is nothing left to check on a page that was closed meanwhile.
    if (ctx.webContents.isDestroyed()) throw new Error("网页已经关闭");
    const { elementType, label, valueBefore, valueAfter, problem, newFields, waiting, offered } = meta;
    this.deps.names.written(fillId);
    this.deps.fillLog.record(fillId, {
      elementType, label, valueAfter, ...(problem ? { problem } : {}),
      valueBefore: elementType === "choice" ? valueBefore : exactBefore ?? valueBefore,
    }, ctx.tabId, urlOf(ctx.webContents));
    this.deps.onWritten(ctx.tabId);
    const [stopped, held] = [await guard.takeStopped(), await guard.takeHeld()];
    return { label, shown: valueAfter, problem, newFields, ...(waiting ? { waiting } : {}), ...(offered ? { offered } : {}),
      ...(stopped ? { stopped } : {}), ...(held ? { held } : {}) };
  }

  /** What a list or calendar shows is judged like every click before it is pressed. */
  #entryCheck(ctx: ActiveTabContext, label: string | undefined): EntryCheck {
    return async (entryId, use = "entry") => {
      await assertNotUserOnlyField(ctx.webContents, entryId);
      await this.deps.clicks.assertAllowed(ctx, entryId, use, label);
      this.deps.requireGranted();
      await sendGuardOf(ctx.webContents).arm("answer");
    };
  }
}
