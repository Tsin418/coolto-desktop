/** The files of one material are there, but what is in them is not what was saved. */
export class MaterialDamagedError extends Error {
  public constructor(cause: unknown) {
    super("这份材料的文件已损坏，读不出来。重新导入原来的文件就能恢复它。", { cause });
    this.name = "MaterialDamagedError";
  }

  /** A disk or permission error says nothing about the content, so it stays what it is. */
  public static from(error: unknown): unknown {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    const system = typeof code === "string" && /^E[A-Z]+$/u.test(code);
    return system ? error : new MaterialDamagedError(error);
  }
}
