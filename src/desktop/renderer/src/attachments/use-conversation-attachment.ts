import { onBeforeUnmount, ref, shallowRef, watch } from "vue";

import type {
  DesktopAgentEvent,
  MessageAttachment,
  MessageAttachmentStatus,
} from "@desktop/types";
import {
  AttachmentEventTracker,
  type AttachmentView,
} from "./attachment-event-tracker";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";

export type { AttachmentView } from "./attachment-event-tracker";

export function useConversationAttachment(
  conversationId: () => string | undefined,
  /** The file of the message before is taken off first. */
  answerSaved: () => Promise<void> = async () => undefined,
) {
  const attachment = ref<AttachmentView>();
  /** Picked instead of a document: its text goes into the message box, it is not attached. */
  const picture = shallowRef<File>();
  const selecting = ref(false);
  const error = ref<string>();
  const tracker = new AttachmentEventTracker();
  const liveVersion = ref(0);

  const unsubscribe = desktopApi.agent.onEvent(handleAgentEvent);
  onBeforeUnmount(unsubscribe);
  watch(conversationId, (id) => void load(id), { immediate: true });

  function liveStatusFor(
    id: string,
    fileId: string,
  ): MessageAttachmentStatus | undefined {
    return tracker.statusFor(id, fileId);
  }

  async function load(id: string | undefined): Promise<void> {
    error.value = undefined;
    if (!id) {
      attachment.value = undefined;
      tracker.clear();
      return;
    }
    try {
      const selected = (await desktopApi.attachments.list(id))[0];
      if (conversationId() === id) {
        attachment.value = tracker.sync(id, selected);
      }
    } catch (cause: unknown) {
      if (conversationId() === id) error.value = ipcErrorText(cause);
    }
  }

  async function select(): Promise<"file" | "picture" | undefined> {
    const id = conversationId();
    if (!id || selecting.value) return undefined;
    selecting.value = true;
    error.value = undefined;
    try {
      await answerSaved();
      const selected = await desktopApi.attachments.select(id);
      if (selected && "picture" in selected) {
        picture.value = new File([selected.picture], selected.filename, { type: selected.type });
        return "picture";
      } else if (selected && conversationId() === id) {
        attachment.value = tracker.sync(id, selected);
        return "file";
      }
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause);
    } finally {
      selecting.value = false;
    }
    return undefined;
  }

  let choosing: Promise<void> = Promise.resolve();
  /** A message sent right after a file was dropped still takes the file along. */
  const chosen = () => choosing;
  function selectFile(file: File, others = 0): Promise<void> {
    return choosing = takeFile(file, others);
  }

  async function takeFile(file: File, others: number): Promise<void> {
    const id = conversationId();
    if (!id || selecting.value) return;
    if (file.type.startsWith("image/")) {
      error.value = translate("对话只能识别 PNG 和 JPG 图片，请截图后粘贴，或另存为 PNG 再添加");
      return;
    }
    selecting.value = true;
    error.value = undefined;
    try {
      await answerSaved();
      const selected = await desktopApi.attachments.selectFile(id, file);
      if (!selected) error.value = translate("这份文件不在电脑上，请先保存再添加");
      else if (conversationId() === id) {
        attachment.value = tracker.sync(id, selected);
        if (others > 0) error.value = translateFormat("一条消息只能带一个文件，这次只附上了“{name}”。其余的请在发送后再添加。", { name: file.name });
      }
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause);
    } finally {
      selecting.value = false;
    }
  }

  /** The file of a sent message, unless another one is attached already. */
  async function restore({ fileId, filename }: Pick<MessageAttachment, "fileId" | "filename">): Promise<void> {
    const id = conversationId();
    if (!id || selecting.value || attachment.value) return;
    selecting.value = true;
    error.value = undefined;
    try {
      await answerSaved();
      if (attachment.value) return;
      const selected = await desktopApi.attachments.restore({ conversationId: id, fileId });
      if (conversationId() !== id) return;
      if (selected) attachment.value = tracker.sync(id, selected);
      else error.value = translateFormat("Coolto 重启后不保留附件“{name}”，请重新添加", { name: filename });
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause);
    } finally {
      selecting.value = false;
    }
  }

  /** Takes off the file that went out with a message; one the user added since then stays. */
  async function takeOff(id: string, fileId: string): Promise<void> {
    await desktopApi.attachments.remove({ conversationId: id, fileId }).catch(() => undefined);
    if (tracker.get(id)?.id === fileId) tracker.remove(id);
    if (attachment.value?.id === fileId) attachment.value = undefined;
  }

  async function remove(): Promise<void> {
    await answerSaved();
    const id = conversationId();
    const selected = attachment.value;
    if (!id || !selected) return;
    error.value = undefined;
    try {
      await desktopApi.attachments.remove({
        conversationId: id,
        fileId: selected.id,
      });
      tracker.remove(id);
      attachment.value = undefined;
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause);
    }
  }

  function handleAgentEvent(
    eventConversationId: string,
    event: DesktopAgentEvent,
  ): void {
    const updated = tracker.handle(eventConversationId, event);
    liveVersion.value = tracker.version;
    if (conversationId() === eventConversationId) attachment.value = updated;
  }

  return {
    attachment,
    picture,
    selecting,
    error,
    select,
    remove,
    takeOff,
    restore,
    liveStatusFor,
    selectFile,
    chosen,
    liveVersion,
  };
}
