import { ref, shallowRef, watch } from "vue";

/**
 * For a button that asks at the first press and clears at the second. A held Enter key repeats
 * the press, so the focus moves to "Cancel"; the second half of a double click does not count.
 */
export function useClearConfirmation() {
  const confirming = ref(false);
  const cancel = shallowRef<HTMLButtonElement>();
  watch(confirming, (asked) => { if (asked) cancel.value?.focus(); }, { flush: "post" });

  /** True when this press is the answer, false when it only asked. */
  function confirmed(press: MouseEvent): boolean {
    if (confirming.value) return press.detail < 2;
    confirming.value = true;
    return false;
  }
  return { confirming, cancel, confirmed };
}
