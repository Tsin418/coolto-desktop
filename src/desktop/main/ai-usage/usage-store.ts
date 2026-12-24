import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { app } from "electron";

import type { ModelUsage } from "../../../agent/model-usage.js";
import type { AiUsagePrice, AiUsageView } from "../../shared/types/ai-usage.js";
import { writeFileDurably } from "../sync/durable-file-write.js";
import { addUsage, parseUsageFile, summarize, type UsageFile } from "./usage-summary.js";

const DIRECTORY = "ai-usage";
/** Bumped by a local clear, so that what was read before it is not written back. */
let generation = 0;

export async function clearStoredAiUsage(userData = app.getPath("userData")): Promise<void> {
  generation += 1;
  await rm(join(userData, DIRECTORY), { recursive: true, force: true, maxRetries: 5 });
}

/** Counts of model requests on this computer. No content, and it is sent nowhere. */
export class AiUsageStore {
  #file: UsageFile | undefined;
  #read = -1;
  #last: Promise<unknown> = Promise.resolve();

  /** `userData` is asked for late: the app may not be ready when this is made. */
  public constructor(private readonly userData: () => string = () => app.getPath("userData")) {}

  public record(usage: ModelUsage): Promise<void> {
    return this.#inTurn(async (file) => { addUsage(file, usage); await this.#write(file); });
  }

  public view(now = new Date()): Promise<AiUsageView> {
    return this.#inTurn(async (file) => summarize(file, now));
  }

  /** A price without either number is removed. */
  public setPrice(price: AiUsagePrice, now = new Date()): Promise<AiUsageView> {
    return this.#inTurn(async (file) => {
      file.prices = file.prices.filter((item) => item.server !== price.server || item.model !== price.model);
      if (price.inputPrice !== undefined || price.outputPrice !== undefined) file.prices.push(price);
      await this.#write(file);
      return summarize(file, now);
    });
  }

  #inTurn<T>(change: (file: UsageFile) => Promise<T>): Promise<T> {
    const done = this.#last.then(async () => change(await this.#load()));
    this.#last = done.catch(() => undefined);
    return done;
  }

  async #load(): Promise<UsageFile> {
    if (this.#file && this.#read === generation) return this.#file;
    this.#read = generation;
    try {
      this.#file = parseUsageFile(await readFile(this.#path(), "utf8"));
    } catch (error: unknown) {
      // Counting starts again after a damaged file; a file that only cannot be read now is kept.
      if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== "ENOENT") {
        this.#read = -1;
        throw error;
      }
      this.#file = { slots: [], prices: [] };
    }
    return this.#file;
  }

  async #write(file: UsageFile): Promise<void> {
    if (this.#read !== generation) return;
    await writeFileDurably(this.#path(), JSON.stringify(file));
  }

  #path(): string {
    return join(this.userData(), DIRECTORY, "usage.json");
  }
}
