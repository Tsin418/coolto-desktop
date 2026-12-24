/** Short names for saved applications and interviews; the Agent never sees their real ids. */
export class TrackerReferences {
  readonly #applications = new Map<string, string>();
  readonly #interviews = new Map<string, string>();

  public application(id: string): string { return name(this.#applications, "app", id); }
  public interview(id: string): string { return name(this.#interviews, "round", id); }

  public applicationId(reference: string): string { return resolve(this.#applications, reference); }
  public interviewId(reference: string): string { return resolve(this.#interviews, reference); }
}

function name(known: Map<string, string>, prefix: string, id: string): string {
  const value = known.get(id) ?? `${prefix}_${known.size + 1}`;
  known.set(id, value);
  return value;
}

function resolve(known: Map<string, string>, value: string): string {
  const id = [...known].find(([, reference]) => reference === value)?.[0];
  if (!id) throw new Error("请先调用 search_tracked_applications，并使用它返回的 applicationRef / interviewRef");
  return id;
}
