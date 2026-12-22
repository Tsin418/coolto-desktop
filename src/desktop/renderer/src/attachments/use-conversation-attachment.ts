import { onBeforeUnmount, ref, watch } from "vue";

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
) {
  const attachment = ref<AttachmentView>();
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

  async function select(): Promise<void> {
    const id = conversationId();
    if (!id || selecting.value) return;
    selecting.value = true;
    error.value = undefined;
    try {
      const selected = await desktopApi.attachments.select(id);
      if (selected && conversationId() === id) {
        attachment.value = tracker.sync(id, selected);
      }
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause);
    } finally {
      selecting.value = false;
    }
  }

  async function selectFile(file: File): Promise<void> {
    const id = conversationId();
    if (!id || selecting.value) return;
    if (file.type.startsWith("image/")) {
      error.value = translate("对话不能读取图片。可以把图片文件导入“材料库”识别文字，再粘贴到对话");
      return;
    }
    selecting.value = true;
    error.value = undefined;
    try {
      const selected = await desktopApi.attachments.selectFile(id, file);
      if (!selected) error.value = translate("这份文件不在电脑上，请先保存再添加");
      else if (conversationId() === id) {
        attachment.value = tracker.sync(id, selected);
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

  async function remove(): Promise<void> {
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
    selecting,
    error,
    select,
    remove,
    restore,
    liveStatusFor,
    selectFile,
    liveVersion,
  };
}
