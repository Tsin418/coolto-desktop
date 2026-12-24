import { onBeforeUnmount, shallowRef, watch } from "vue";

import { ipcErrorText } from "../app/ipc-error-text.js";
import { translate, translateFormat } from "../i18n/locale.js";
import { desktopApi } from "../lib/desktop-api.js";
import { publishComposerDraft } from "./composer-draft-channel.js";

/** What the host allows; checked before the picture is read. */
const MAX_BYTES = 20 * 1024 * 1024;

/** A picture whose text can be recognized; any other one is told so with the other files. */
export function isPictureFile(file: { type: string }): boolean {
  return file.type === "image/png" || file.type === "image/jpeg";
}

/**
 * Turns a picture pasted, dropped or chosen in the chat into text in the message box, where the
 * user checks it before anything is sent: a screenshot of a job is read with mistakes.
 */
export function usePictureText(conversationId: () => string | undefined) {
  const reading = shallowRef(false);
  const notice = shallowRef<string>();
  const error = shallowRef<string>();
  let request = 0;
  /** Added while another one was being read. */
  let skipped = 0;

  /** The picture being read; the host is told to stop when it is given up. */
  let running: string | undefined;

  function cancel(): void {
    if (running) void desktopApi.material.cancelReadPicture(running).catch(() => undefined);
    running = undefined;
    request += 1;
    reading.value = false;
  }

  function reset(): void {
    cancel();
    notice.value = undefined;
    error.value = undefined;
  }

  /** The user sent a message or attached a file. A picture still being read is no part of that and goes on. */
  function moveOn(): void {
    if (!reading.value) reset();
  }

  /** `others`: how many more files came with it; one is taken at a time. */
  async function read(file: File, others = 0): Promise<void> {
    if (reading.value) { skipped += 1; return; }
    reset();
    skipped = 0;
    if (file.size > MAX_BYTES) {
      error.value = translate("图片超过 20 MB，请缩小或截取需要的部分");
      return;
    }
    const mine = ++request;
    reading.value = true;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (mine !== request) return;
      running = crypto.randomUUID();
      const text = await desktopApi.material.readPicture(bytes, running);
      if (mine !== request) return;
      publishComposerDraft(text, { append: true });
      notice.value = translate("已识别图片里的文字。可能有错字，请先核对再发送。");
      if (others + skipped > 0) error.value = translateFormat("一次只能识别一张图片，这次识别了“{name}”。其余的请再添加一次。", { name: file.name });
    } catch (cause: unknown) {
      if (mine === request) error.value = ipcErrorText(cause);
    } finally {
      if (mine === request) { reading.value = false; running = undefined; }
    }
  }

  // The message box is shared: text for one chat must not appear in another.
  watch(conversationId, reset);
  onBeforeUnmount(cancel);
  return { reading, notice, error, read, cancel, reset, moveOn };
}
