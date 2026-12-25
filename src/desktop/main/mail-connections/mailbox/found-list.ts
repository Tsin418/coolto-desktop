import type { FoundNoticeView } from "../../../shared/types/mailboxes.js";
import type { NoticeUndoResult } from "../../../shared/types/notices.js";
import { settle, unsettle } from "./found-notices.js";
import type { SavedMailboxes, SavedNotice } from "./mailbox-state.js";

export interface FoundListInput {
  state(): Promise<SavedMailboxes>;
  save(state: SavedMailboxes, tell?: boolean): Promise<void>;
  now(): number;
  /** How each looks next to the tracker; no view when there is nothing left to do about it. */
  present(notices: readonly SavedNotice[]): Promise<{ notice: SavedNotice; view: FoundNoticeView | null }[]>;
}

const MOST_KEPT = 50;

/** The found mails that wait for the user, and the way back onto the list when a save is taken back. */
export class FoundList {
  /** Taken off the list since the app was started; `known`: only because the tracker had it. */
  readonly #dealt = new Map<string, { notice: SavedNotice; known: boolean }>();
  /** What was judged before a save was taken back says nothing after it. */
  #undos = 0;

  public constructor(private readonly input: FoundListInput) {}

  /** The notices that still are news. Those the tracker knows by now are taken off for good. */
  public async list(): Promise<FoundNoticeView[]> {
    const state = await this.input.state();
    const undos = this.#undos;
    const views = await this.input.present([...state.found]);
    const left = undos !== this.#undos ? []
      : state.found.filter((item) => views.some(({ notice, view }) => notice === item && !view));
    if (left.length > 0) {
      this.#settle(state, left, true);
      await this.input.save(state, false);
    }
    return views.flatMap(({ view }) => view ? [view] : [])
      .sort((one, other) => other.receivedAt.localeCompare(one.receivedAt));
  }

  public async text(id: string): Promise<string> {
    const notice = (await this.input.state()).found.find((item) => item.id === id);
    if (!notice) throw new Error("这条通知已经处理过了");
    return notice.text;
  }

  public async dismiss(id: string): Promise<void> {
    const state = await this.input.state();
    this.#settle(state, state.found.filter((item) => item.id === id), false);
    await this.input.save(state);
  }

  /**
   * Runs the undo of a save. Afterwards the mail it came from waits here again, and so does every
   * other one that left the list only because the tracker knew it from that save.
   */
  public async takeBack(id: string | undefined, undo: () => Promise<NoticeUndoResult>): Promise<NoticeUndoResult> {
    // Mails that cannot be read or written now must not stand in the way of the undo.
    const state = await this.input.state().catch(() => undefined);
    const save = (tell: boolean) => state && this.input.save(state, tell).catch(() => undefined);
    this.#undos += 1;
    // Put back first: a quit in between loses no mail, and what is saved leaves the list by itself.
    const early = state && id !== undefined && this.#restore(state, (key) => key === id);
    if (early) await save(false);
    let undone = false;
    try {
      const result = await undo();
      undone = result.status === "undone";
      return result;
    } finally {
      this.#undos += 1;
      if (undone && state) {
        if (this.#restore(state, (key, known) => known || key === id) || early) await save(true);
      } else if (early) {
        this.#settle(state!, state!.found.filter((item) => item.id === id), false);
        await save(false);
      }
    }
  }

  /** Nothing is kept of a mailbox that was disconnected. */
  public forget(mailboxId: string): void {
    for (const [id, { notice }] of this.#dealt) if (notice.mailboxId === mailboxId) this.#dealt.delete(id);
  }

  #settle(state: SavedMailboxes, notices: readonly SavedNotice[], known: boolean): void {
    for (const notice of notices) this.#dealt.set(notice.id, { notice, known });
    for (const old of [...this.#dealt.keys()].slice(0, -MOST_KEPT)) this.#dealt.delete(old);
    settle(state, notices, this.input.now());
  }

  #restore(state: SavedMailboxes, wanted: (id: string, known: boolean) => boolean): boolean {
    const back = [...this.#dealt].filter(([id, { notice, known }]) =>
      wanted(id, known) && state.mailboxes.some((item) => item.id === notice.mailboxId));
    for (const [id, { notice }] of back) {
      this.#dealt.delete(id);
      unsettle(state, notice);
    }
    return back.length > 0;
  }
}
