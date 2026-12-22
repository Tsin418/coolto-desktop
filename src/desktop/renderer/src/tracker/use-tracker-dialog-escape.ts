import { useEscapeLayer } from "../composables/use-escape-layer.js";

interface Value<T> { value: T }

interface TrackerDialogs {
  tracker: { busy: Value<boolean> };
  createOpen: Value<boolean>;
  createProposal: Value<unknown>;
  correctionProposal: Value<unknown>;
  transitionApplication: Value<unknown>;
  transitionTarget: Value<unknown>;
  deleteTarget: Value<unknown>;
}

interface RecoveryDialog {
  open: Value<boolean>;
  busy: Value<boolean>;
  proposal: Value<unknown>;
}

/** Escape in the tracker's own dialogs does what their cancel or back button does. */
export function useTrackerDialogEscape(page: TrackerDialogs, recovery: RecoveryDialog): void {
  function dialog(open: () => unknown, busy: Value<boolean>, close: () => void): void {
    useEscapeLayer(() => Boolean(open()), () => { if (!busy.value) close(); }, { dialog: true });
  }
  const { busy } = page.tracker;
  dialog(() => page.createOpen.value, busy, () => { page.createOpen.value = false; });
  dialog(() => page.createProposal.value, busy, () => { page.createProposal.value = undefined; });
  dialog(() => page.correctionProposal.value, busy, () => {
    page.correctionProposal.value = undefined;
  });
  dialog(() => page.transitionApplication.value && page.transitionTarget.value, busy, () => {
    page.transitionApplication.value = undefined;
    page.transitionTarget.value = undefined;
  });
  dialog(() => page.deleteTarget.value, busy, () => { page.deleteTarget.value = undefined; });
  dialog(() => recovery.open.value, recovery.busy, () => { recovery.open.value = false; });
  dialog(() => recovery.open.value && recovery.proposal.value, recovery.busy, () => {
    recovery.proposal.value = undefined;
  });
}
