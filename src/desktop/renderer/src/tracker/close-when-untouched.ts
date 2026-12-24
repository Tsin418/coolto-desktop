/** A click beside a dialog is easily made by accident; it must not throw away input. */
export function closeWhenUntouched(form: object, busy: () => boolean | undefined, close: () => void): () => void {
  const untouched = JSON.stringify(form);
  return () => { if (!busy() && JSON.stringify(form) === untouched) close(); };
}
