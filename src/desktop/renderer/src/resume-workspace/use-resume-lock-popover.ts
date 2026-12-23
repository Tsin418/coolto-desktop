import { nextTick, ref, type Ref } from "vue";

import type { ResumeChatReference, ResumeDraftDetail } from "@desktop/types";
import { publishResumeReference } from "./resume-reference-channel";
import { translate } from "../i18n/locale";

interface LockedPopover {
  left: number;
  top: number;
  reference: ResumeChatReference;
}

/** Its height, a little rounded up, to know whether it fits below the field. */
const HEIGHT = 150;

export function useResumeLockPopover(
  viewport: Ref<HTMLElement | undefined>,
  draft: () => ResumeDraftDetail,
) {
  const locked = ref<LockedPopover>();
  const popover = ref<HTMLElement>();
  let field: HTMLElement | undefined;

  function makeLocked(element: HTMLElement): void {
    if (element.classList.contains("resume-editable-text")) return;
    element.classList.add("resume-locked-field");
    // Without a role only the hint was read, never the words it is about.
    element.role = "button";
    element.tabIndex = 0;
    element.title = translate("此内容来自固定资产");
    const show = () => showLockedExplanation(element);
    element.addEventListener("click", show);
    element.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        show();
      }
    });
  }

  function showLockedExplanation(element: HTMLElement): void {
    const container = viewport.value;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const itemId = element.closest<HTMLElement>("[data-item-id]")?.dataset.itemId;
    const sectionId = element.closest<HTMLElement>("[data-section-id]")?.dataset.sectionId;
    field = element;
    const below = rect.bottom - containerRect.top + 8;
    const above = rect.top - containerRect.top - HEIGHT - 8;
    locked.value = {
      left: Math.max(
        12,
        Math.min(container.clientWidth - 264, rect.left - containerRect.left),
      ),
      top: container.scrollTop
        + (below + HEIGHT <= container.clientHeight || above < 0 ? Math.max(12, below) : above),
      reference: {
        artifactId: draft().artifactId,
        targetType: "locked_field",
        targetId: itemId ?? sectionId ?? "contact",
        label: element.innerText.trim().slice(0, 64) || translate("固定信息"),
      },
    };
    void nextTick(() => popover.value?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }));
  }

  function close(): void {
    locked.value = undefined;
    field?.focus({ preventScroll: true });
  }

  /** The focus went on to something the popover would hide. */
  function leave(event: FocusEvent): void {
    if (!popover.value?.contains(event.relatedTarget as Node | null)) locked.value = undefined;
  }

  function sendLockedToChat(): void {
    if (!locked.value) return;
    publishResumeReference(locked.value.reference);
    locked.value = undefined;
  }

  return { close, leave, locked, makeLocked, popover, sendLockedToChat };
}
