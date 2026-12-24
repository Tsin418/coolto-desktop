let requested = false;

/** The job library opens with its form for a new job, once. */
export function requestAddJob(): void {
  requested = true;
}

export function takeAddJobRequest(): boolean {
  const open = requested;
  requested = false;
  return open;
}
