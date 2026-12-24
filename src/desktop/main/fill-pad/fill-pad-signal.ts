/** Lets data writes and the clearing of data reach the fill window without knowing about windows. */
interface FillPadHandle {
  changed(): void;
  close(): void;
}

let handle: FillPadHandle | undefined;

export function setFillPadHandle(next: FillPadHandle | undefined): void {
  handle = next;
}

export function fillPadDataChanged(): void {
  handle?.changed();
}

export function closeFillPad(): void {
  handle?.close();
}
