import type { DesktopApi } from "@desktop/types";
import { ref, shallowRef, type Ref } from "vue";

import { ipcErrorText } from "../app/ipc-error-text";
import { translate } from "../i18n/locale";

/** What the host allows; checked before the picture is read. */
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * A screenshot of a text message or a chat, put into the notice box. Its text is recognized on this
 * computer and lands in the box to be checked before anything is read from it. `atOnce`: the user
 * handed over the screenshot to have it read, so no second button is needed.
 */
export function useNoticePicture(api: Pick<DesktopApi, "material">, notice: Ref<string>, atOnce = false) {
  const picture = shallowRef<File>();
  const reading = ref(false);
  const error = ref<string>();
  const read = ref(false);
  let request = 0;
  /** The picture being read; the host is told to stop when it is given up. */
  let running: string | undefined;
  /** With `atOnce`, a long posting comes as several screenshots: each is read after the one before. */
  let waiting: File[] = [];

  /** True when the files held a picture. */
  function take(files: Iterable<File> | undefined): boolean {
    const pictures = [...files ?? []].filter((file) => file.type === "image/png" || file.type === "image/jpeg");
    if (!pictures.length) return false;
    const small = pictures.filter((file) => file.size <= MAX_BYTES);
    const tooLarge = translate("图片超过 20 MB，请缩小或截取需要的部分");
    if (atOnce && reading.value) {
      waiting.push(...small);
      if (small.length < pictures.length) error.value = tooLarge;
      return true;
    }
    clear();
    const [first, ...others] = atOnce ? small : small.slice(0, 1);
    if (!first) error.value = tooLarge;
    else {
      picture.value = first;
      waiting = others;
      if (atOnce) void recognize();
    }
    return true;
  }

  function clear(): void {
    if (running) void api.material.cancelReadPicture(running).catch(() => undefined);
    running = undefined;
    waiting = [];
    request += 1;
    picture.value = undefined;
    reading.value = false;
    error.value = undefined;
    read.value = false;
  }

  async function recognize(): Promise<void> {
    const file = picture.value;
    if (!file || reading.value) return;
    const mine = ++request;
    reading.value = true;
    error.value = undefined;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (mine !== request) return;
      running = crypto.randomUUID();
      const text = await api.material.readPicture(bytes, running);
      if (mine !== request) return;
      notice.value = [notice.value.trim(), text.trim()].filter(Boolean).join("\n");
      picture.value = undefined;
      read.value = true;
    } catch (cause: unknown) {
      if (mine === request) error.value = ipcErrorText(cause);
    } finally {
      if (mine === request) {
        reading.value = false;
        running = undefined;
        // After a failure the picture stays to be tried again, and the others wait behind it.
        if (!picture.value && waiting.length) {
          picture.value = waiting.shift();
          void recognize();
        }
      }
    }
  }

  return { picture, reading, error, read, take, clear, recognize };
}
