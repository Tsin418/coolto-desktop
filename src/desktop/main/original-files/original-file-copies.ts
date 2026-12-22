import { access, writeFile } from "node:fs/promises";
import { basename, extname } from "node:path";

import type { OriginalFileReference } from "../../shared/types/original-files.js";
import { saveFailure } from "../save-failure.js";

export interface OriginalFile {
  /** The name the file had when the user added it. */
  filename: string;
  content: Uint8Array;
}

export interface OriginalFileCopyHost {
  read(file: OriginalFileReference): Promise<OriginalFile>;
  choosePath(suggestedFilename: string): Promise<string | undefined>;
  /** Empty when it worked, otherwise what the system says. */
  openPath(path: string): Promise<string>;
  showInFolder(path: string): void;
}

/** Copies of the user's own files. Paths stay in this process; the window only knows the records. */
export class OriginalFileCopies {
  readonly #saved = new Map<string, string>();

  public constructor(private readonly host: OriginalFileCopyHost) {}

  public async save(file: OriginalFileReference): Promise<{ filename: string } | null> {
    const { filename, content } = await this.host.read(file);
    const chosen = await this.host.choosePath(filename);
    if (!chosen) return null;
    // Whatever name is typed, the copy stays the kind of file it is.
    const type = extname(filename);
    const path = extname(chosen).toLowerCase() === type.toLowerCase() ? chosen : `${chosen}${type}`;
    try {
      await writeFile(path, content, path === chosen ? {} : { flag: "wx" });
    } catch (error: unknown) {
      throw new Error(saveFailure(error));
    }
    this.#saved.set(keyOf(file), path);
    return { filename: basename(path) };
  }

  public async open(file: OriginalFileReference): Promise<void> {
    if (await this.host.openPath(await this.#copyOf(file))) {
      throw new Error("这台电脑上没有能打开它的程序，请在文件夹中查看");
    }
  }

  public async show(file: OriginalFileReference): Promise<void> {
    this.host.showInFolder(await this.#copyOf(file));
  }

  async #copyOf(file: OriginalFileReference): Promise<string> {
    const path = this.#saved.get(keyOf(file));
    if (path && await access(path).then(() => true, () => false)) return path;
    throw new Error("另存的那份已经不在原来的位置，请再存一次");
  }
}

function keyOf(file: OriginalFileReference): string {
  return `${file.kind}:${file.id}`;
}
