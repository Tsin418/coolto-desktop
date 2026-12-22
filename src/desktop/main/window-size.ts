export interface WindowSize { width: number; height: number; minWidth: number; minHeight: number }

/**
 * A small laptop at 125% scaling has less room than the usual minimum size. The window would
 * reach below the screen and hide the message box, so it never starts larger than the screen.
 */
export function windowSizeFor(wanted: WindowSize, workArea: { width: number; height: number }): WindowSize {
  return {
    width: Math.min(wanted.width, workArea.width),
    height: Math.min(wanted.height, workArea.height),
    minWidth: Math.min(wanted.minWidth, workArea.width),
    minHeight: Math.min(wanted.minHeight, workArea.height),
  };
}
