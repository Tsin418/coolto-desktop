import { watch } from "vue";

/**
 * A reload triggered by `sync:completed` (sent after any local business write)
 * waits while `hold()` is true, e.g. while an editor with unsaved work is open,
 * and runs once when the hold is released.
 */
export function useHeldSyncReload(
  reload: () => void,
  hold?: () => boolean,
): () => void {
  let held = false;
  if (hold) {
    watch(hold, (holding) => {
      if (holding || !held) return;
      held = false;
      reload();
    });
  }
  return () => {
    if (hold?.()) held = true;
    else reload();
  };
}
