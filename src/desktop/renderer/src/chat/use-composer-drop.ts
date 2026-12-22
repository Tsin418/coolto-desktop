import { getCurrentInstance, onBeforeUnmount, onMounted, shallowRef } from "vue";

import type { ResumeChatReference } from "../../../shared/types.js";

interface ComposerDropOptions {
  /** `others`: how many more files came with it. One message carries one file. */
  selectAttachmentFile(file: File, others: number): void;
  selectResumeReference(reference: ResumeChatReference): void;
  /** While the box takes no input, a file dropped next to it is not taken either. */
  blocked?(): boolean;
}

export function useComposerDrop(options: ComposerDropOptions) {
  const dragActive = shallowRef(false);
  const composer = getCurrentInstance();
  let stopWatchingChat: (() => void) | undefined;
  if (composer) {
    onMounted(() => { stopWatchingChat = takeFilesDroppedOnChat(composer.proxy?.$el as HTMLElement | undefined); });
    onBeforeUnmount(() => stopWatchingChat?.());
  }

  /** A file dropped anywhere on the chat is meant for the message box; it used to be ignored there. */
  function takeFilesDroppedOnChat(box: HTMLElement | undefined): (() => void) | undefined {
    const pane = box?.closest?.<HTMLElement>(".chat-pane");
    if (!pane) return undefined;
    const takes = (event: DragEvent) => !event.defaultPrevented && !options.blocked?.()
      && Boolean(event.dataTransfer?.types.includes("Files"));
    const over = (event: DragEvent) => { if (takes(event)) handleDragOver(event); };
    const drop = (event: DragEvent) => { if (takes(event)) handleDrop(event); };
    pane.addEventListener("dragover", over);
    pane.addEventListener("dragleave", handleDragLeave);
    pane.addEventListener("drop", drop);
    return () => {
      pane.removeEventListener("dragover", over);
      pane.removeEventListener("dragleave", handleDragLeave);
      pane.removeEventListener("drop", drop);
    };
  }

  function handleDrop(event: DragEvent): void {
    event.preventDefault();
    dragActive.value = false;
    if (selectFile(event.dataTransfer?.files)) return;
    const encoded = event.dataTransfer?.getData(
      "application/x-coolto-resume-reference",
    );
    if (!encoded) return;
    try {
      const reference = JSON.parse(encoded) as unknown;
      if (isResumeReference(reference)) {
        options.selectResumeReference(reference);
      }
    } catch {
      return;
    }
  }

  /** A copied file is attached. Text wins: Office puts a picture of it on the clipboard as well. */
  function handlePaste(event: ClipboardEvent): void {
    const files = event.clipboardData?.files;
    if (!files?.length || event.clipboardData?.getData("text/plain")) return;
    event.preventDefault();
    selectFile(files);
  }

  function handleFileInput(event: Event): void {
    const input = event.currentTarget as HTMLInputElement | null;
    selectFile(input?.files);
    if (input) input.value = "";
  }

  function handleDragOver(event: DragEvent): void {
    event.preventDefault();
    dragActive.value = true;
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }

  function handleDragLeave(event: DragEvent): void {
    const container = event.currentTarget as HTMLElement | null;
    const related = event.relatedTarget as Node | null;
    if (!container || !related || !container.contains(related)) {
      dragActive.value = false;
    }
  }

  function selectFile(files: FileList | null | undefined): boolean {
    const file = files?.[0];
    if (file) options.selectAttachmentFile(file, files.length - 1);
    return Boolean(file);
  }

  return {
    dragActive,
    handleDragLeave,
    handleDragOver,
    handleDrop,
    handleFileInput,
    handlePaste,
  };
}

function isResumeReference(value: unknown): value is ResumeChatReference {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ResumeChatReference>;
  return (
    typeof candidate.artifactId === "string" &&
    typeof candidate.targetId === "string" &&
    typeof candidate.label === "string"
  );
}
