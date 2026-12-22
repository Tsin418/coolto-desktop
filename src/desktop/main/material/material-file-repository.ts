import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";

import { syncScopeKey } from "../../../privacy/local-scope.js";
import {
  EncryptedMaterialRepository,
  type MaterialRepository,
} from "../../../material/material-repository.js";
import { createUnavailableMaterialRepository } from "../../../material/material-repository-unavailable.js";
import { loadOrCreateMaterialKey, LOST_MATERIAL_KEY } from "./material-key-store.js";

export class MaterialFileRepository extends EncryptedMaterialRepository {
  public constructor(root: string, ownerId: string, key: Uint8Array, scopeKey = "default") {
    super(root, ownerId, key, scopeKey);
  }

  /**
   * A lost key does not reject: the repository opens with the other user services, and none of
   * them may fail over it. The returned repository then refuses material work until the key is back.
   */
  public static async openForOwner(ownerId: string, apiBaseUrl = "https://local.invalid"): Promise<MaterialRepository> {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("系统安全存储不可用，无法打开材料仓库");
    }
    const scope = syncScopeKey(apiBaseUrl, ownerId);
    const root = join(app.getPath("userData"), "materials", scope);
    await mkdir(root, { recursive: true, mode: 0o700 });
    const key = await loadOrCreateMaterialKey(root);
    if (!key) {
      return createUnavailableMaterialRepository(LOST_MATERIAL_KEY,
        () => rm(root, { recursive: true, force: true, maxRetries: 5 }));
    }
    return new MaterialFileRepository(root, ownerId, key, scope);
  }
}

export interface MaterialRepositoryFactory {
  open(ownerId: string, apiBaseUrl?: string): Promise<MaterialRepository>;
}

export function createMaterialRepositoryFactory(): MaterialRepositoryFactory {
  return { open: (ownerId, apiBaseUrl) => MaterialFileRepository.openForOwner(ownerId, apiBaseUrl) };
}
