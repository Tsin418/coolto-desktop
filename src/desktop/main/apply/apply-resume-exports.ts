import { createHash } from "node:crypto";
import { access, mkdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

import type { ApplyResumeChoice } from "../../../apply/apply-types.js";
import { resumePdfFilename } from "../../../resume/export/filename.js";
import { atomicWritePdf } from "../atomic-pdf-writer.js";
import { saveFailure } from "../save-failure.js";

export interface ApplyResumeFile {
  extension: string;
  content: Uint8Array;
}

export interface ApplyExportHost {
  folder(): string;
  /** Changes whenever the resume does, so an old copy is not taken for the new one. */
  version(resume: ApplyResumeChoice): Promise<string>;
  read(resume: ApplyResumeChoice): Promise<ApplyResumeFile>;
  showInFolder(path: string): void;
}

interface SavedCopy {
  key: string;
  path: string;
  sha256: string;
}

const MAX_COPIES = 200;

/** Copies of resumes to attach or upload by hand. Paths stay in this process. */
export class ApplyResumeExports {
  readonly #saved = new Map<string, SavedCopy>();

  public constructor(private readonly host: ApplyExportHost) {}

  public async save(jdId: string, resume: ApplyResumeChoice, name: string): Promise<{ filename: string }> {
    const folder = this.host.folder();
    const base = resumePdfFilename(name).replace(/\.pdf$/u, "");
    const key = [resume.kind, resume.id, await this.host.version(resume), base].join("\0");
    const before = this.#saved.get(jdId);
    // Printing the same page twice gives different bytes; the copy of a moment ago is still right.
    if (before?.key === key && await sha256Of(before.path) === before.sha256) {
      return { filename: basename(before.path) };
    }
    const { content, extension } = await this.host.read(resume);
    const sha256 = hash(content);
    try {
      await mkdir(folder, { recursive: true });
      const path = await freePath(folder, base, extension, sha256);
      if (await sha256Of(path) !== sha256) await atomicWritePdf(path, content);
      this.#saved.set(jdId, { key, path, sha256 });
      return { filename: basename(path) };
    } catch (error: unknown) {
      throw new Error(saveFailure(error));
    }
  }

  public async show(jdId: string): Promise<void> {
    const path = this.#saved.get(jdId)?.path;
    if (!path || !await exists(path)) throw new Error("导出的简历已经不在原来的位置，请再导出一次");
    this.host.showInFolder(path);
  }
}

/** A file of the user with that name stays as it is. */
async function freePath(folder: string, base: string, extension: string, sha256: string): Promise<string> {
  for (let copy = 1; copy <= MAX_COPIES; copy += 1) {
    const path = join(folder, `${base}${copy === 1 ? "" : ` (${copy})`}${extension}`);
    const present = await sha256Of(path);
    if (present === sha256 || (present === undefined && !await exists(path))) return path;
  }
  throw Object.assign(new Error("no free name"), { code: "EEXIST" });
}

async function sha256Of(path: string): Promise<string | undefined> {
  return readFile(path).then(hash, () => undefined);
}

function exists(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false);
}

function hash(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}
