/** Holds the latest imports in memory and on the disk; writes that come quickly share one. */
import { addImported, forgetImported, savedImportBatches, withinLimits } from "../../../tracker/sheet/import-batches.js";
import type { SheetImportBatch, SheetImportItem } from "../../shared/types.js";

export interface SheetImportBatchFile {
  /** Undefined when there is none, or one that does not open. */
  read(): Promise<unknown>;
  write(batches: readonly SheetImportBatch[]): Promise<void>;
}

export class SheetImportBatchStore {
  #batches: SheetImportBatch[] | undefined;
  #loading: Promise<SheetImportBatch[]> | undefined;
  #next: Promise<void> | undefined;
  #tail: Promise<unknown> = Promise.resolve();

  public constructor(private readonly file: SheetImportBatchFile, private readonly now: () => number = Date.now) {}

  public async list(): Promise<SheetImportBatch[]> {
    return structuredClone(withinLimits(await this.#load(), this.now()));
  }

  public async record(batchId: string, item: SheetImportItem): Promise<void> {
    await this.#load();
    this.#batches = addImported(this.#batches!, batchId, item, this.now());
    await this.#save();
  }

  public async forget(batchId: string, ids: readonly string[]): Promise<void> {
    await this.#load();
    this.#batches = forgetImported(this.#batches!, batchId, ids, this.now());
    await this.#save();
  }

  /** Settles when what was being written is on the disk. */
  public written(): Promise<unknown> { return this.#tail; }

  async #load(): Promise<SheetImportBatch[]> {
    // A read that failed is tried again, so that the next write does not replace what is there.
    this.#loading ??= this.file.read().then(
      (value) => this.#batches = savedImportBatches(value),
      (error: unknown) => { this.#loading = undefined; throw error; },
    );
    await this.#loading;
    return this.#batches!;
  }

  #save(): Promise<void> {
    if (!this.#next) {
      this.#next = this.#tail.then(() => {
        this.#next = undefined;
        return this.file.write(this.#batches!);
      });
      this.#tail = this.#next.catch(() => undefined);
    }
    return this.#next;
  }
}
