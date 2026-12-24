import { rename } from "node:fs/promises";

/**
 * Puts a settings file that could not be opened beside the new one, before anything is written in its
 * place: the key it was written with may come back.
 */
export async function keepAside(path: string): Promise<void> {
  await rename(path, path.replace(/\.coolto$/u, `.unreadable-${Date.now()}.coolto`))
    .catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; });
}
