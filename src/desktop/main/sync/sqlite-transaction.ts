import type { DatabaseSync } from "node:sqlite";

/** SQLite result codes the user can do something about. */
const CAUSES: Record<number, { code: string; message: string }> = {
  5: { code: "EBUSY", message: "本机数据正被其他程序使用，这次修改没有保存。请关闭那个程序后再试。" },
  13: { code: "ENOSPC", message: "磁盘空间不足，这次修改没有保存。请腾出一些空间后再试。" },
};

export function withImmediateTransaction<T>(
  database: DatabaseSync,
  operation: () => T,
): T {
  let open = false;
  try {
    database.exec("BEGIN IMMEDIATE");
    open = true;
    const result = operation();
    database.exec("COMMIT");
    return result;
  } catch (error: unknown) {
    if (open) {
      // On a full disk SQLite has rolled back already; saying so must not hide the reason.
      try { database.exec("ROLLBACK"); } catch { /* nothing left to undo */ }
    }
    throw explained(error);
  }
}

function explained(error: unknown): unknown {
  const code = error instanceof Error ? Reflect.get(error, "errcode") : undefined;
  const known = typeof code === "number" ? CAUSES[code & 0xff] : undefined;
  return known ? Object.assign(new Error(known.message, { cause: error }), { code: known.code }) : error;
}
