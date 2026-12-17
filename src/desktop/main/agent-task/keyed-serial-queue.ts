/**
 * Runs tasks that share a key one after another within this process, so a
 * read-check-write sequence for one receipt or one submission key cannot
 * interleave with another for the same key. Different keys run concurrently.
 */
export class KeyedSerialQueue {
  readonly #tails = new Map<string, Promise<void>>();

  public run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.#tails.get(key) ?? Promise.resolve();
    const result = previous.then(task);
    const tail = result.then(() => undefined, () => undefined);
    this.#tails.set(key, tail);
    void tail.then(() => {
      if (this.#tails.get(key) === tail) this.#tails.delete(key);
    });
    return result;
  }
}
