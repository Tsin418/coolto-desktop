import { createHash, randomUUID } from "node:crypto";

import { MaterialDamagedError } from "./material-damaged-error.js";
import { canonicalMaterialJson, type MaterialCanonicalValue } from "./material-identity.js";
import type { MaterialCatalogEntry, MaterialRepository } from "./material-repository.js";

export interface MaterialDeleteImpact {
  materialId: string;
  confirmationToken: string;
  affectedExperiences: Array<{ experienceId: string; citationCount: number }>;
  publishedAssetsPreserved: boolean;
}

export class MaterialDeleteImpactService {
  readonly #pending = new Map<string, { materialId: string; contentHash: string; impactDigest: string; damaged: boolean }>();

  public constructor(private readonly repository: MaterialRepository) {}

  public async preview(materialId: string): Promise<MaterialDeleteImpact> {
    const damaged = await this.#isDamaged(materialId);
    // The list knows the name and the links of a material whose own files are unreadable.
    const record = damaged ? await this.#listed(materialId) : await this.repository.get(materialId);
    if (!record) throw new Error(`Material ${materialId} 不存在`);
    const confirmationToken = `mat-delete-${randomUUID()}`;
    this.#pending.set(confirmationToken, {
      materialId: record.asset.identity.materialId,
      contentHash: record.asset.identity.contentHash,
      impactDigest: materialDeleteImpactDigest(record),
      damaged,
    });
    return {
      materialId: record.asset.identity.materialId,
      confirmationToken,
      affectedExperiences: record.relations
        .map((relation) => ({
          experienceId: relation.experienceId,
          citationCount: relation.citations.length,
        }))
        .sort((left, right) => left.experienceId.localeCompare(right.experienceId)),
      publishedAssetsPreserved: true,
    };
  }

  public cancel(confirmationToken: string): void {
    this.#pending.delete(confirmationToken);
  }

  public async confirm(confirmationToken: string): Promise<void> {
    const pending = this.#pending.get(confirmationToken);
    if (!pending) throw new Error("材料删除确认已取消或已使用");
    this.#pending.delete(confirmationToken);
    if (pending.damaged) {
      const entry = await this.#isDamaged(pending.materialId) ? await this.#listed(pending.materialId) : undefined;
      if (!entry || materialDeleteImpactDigest(entry) !== pending.impactDigest) {
        throw new Error("材料已变化，请重新查看删除影响");
      }
      return this.repository.remove(pending.materialId);
    }
    await this.repository.compareAndRemove(
      pending.materialId,
      pending.contentHash,
      (record) => materialDeleteImpactDigest(record) === pending.impactDigest,
    );
  }

  async #isDamaged(materialId: string): Promise<boolean> {
    return this.repository.get(materialId).then(() => false, (error: unknown) => {
      if (error instanceof MaterialDamagedError) return true;
      throw error;
    });
  }

  async #listed(materialId: string): Promise<MaterialCatalogEntry | undefined> {
    return (await this.repository.list()).find((entry) => entry.asset.identity.materialId === materialId);
  }
}

export function materialDeleteImpactDigest(
  record: Pick<MaterialCatalogEntry, "asset" | "lifecycleStatus" | "relations"> & Partial<Pick<MaterialCatalogEntry, "classification">>,
): string {
  const snapshot = {
    identity: record.asset.identity,
    lifecycleStatus: record.lifecycleStatus,
    classification: record.classification ?? "unclassified",
    relations: record.relations
      .map((relation) => ({
        relationId: relation.relationId,
        experienceId: relation.experienceId,
        citations: relation.citations,
        createdAt: relation.createdAt,
      }))
      .sort((left, right) => left.relationId.localeCompare(right.relationId)),
  };
  return createHash("sha256")
    .update(canonicalMaterialJson(snapshot as unknown as MaterialCanonicalValue), "utf8")
    .digest("hex");
}
