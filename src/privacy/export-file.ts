import { buildExportAad, manifestRootSha256 } from "./export-canonical.js";
import { decryptExportPayload, EXPORT_MAX_BYTES, ExportDecryptError } from "./export-crypto.js";
import type { ExportEnvelopeV1 } from "./export-types.js";

export type ExportFileProblem = "not_an_export" | "newer" | "too_large" | "damaged" | "passphrase";

/** Why an export file cannot be opened; the caller says it in its own words. */
export class ExportFileError extends Error {
  public constructor(public readonly reason: ExportFileProblem) {
    super(`export file: ${reason}`);
    this.name = "ExportFileError";
  }
}

export function assertExportFileSize(bytes: number): void {
  if (bytes > EXPORT_MAX_BYTES) throw new ExportFileError("too_large");
}

/** Reads the outer part of an export. Nothing in it is trusted before the body is decrypted. */
export function parseExportEnvelope(text: string): ExportEnvelopeV1 {
  let value: Partial<ExportEnvelopeV1> | null;
  try {
    value = JSON.parse(text) as Partial<ExportEnvelopeV1> | null;
  } catch {
    throw new ExportFileError(text.includes('"coolto-data-export"') ? "damaged" : "not_an_export");
  }
  if (value?.format !== "coolto-data-export") throw new ExportFileError("not_an_export");
  if (value.schemaVersion !== 1) {
    throw new ExportFileError(Number(value.schemaVersion) > 1 ? "newer" : "damaged");
  }
  const { encryption, manifest, payload } = value;
  const encoded = [payload, encryption?.salt, encryption?.nonce, encryption?.tag];
  if (!manifest?.body || encoded.some((item) => typeof item !== "string")) throw new ExportFileError("damaged");
  return value as ExportEnvelopeV1;
}

/** The decrypted body, exactly as it was written. */
export async function openExportEnvelope(envelope: ExportEnvelopeV1, passphrase: string): Promise<Buffer> {
  const { format, exportId, scope, snapshot, manifest, encryption, payload } = envelope;
  // The root covers the readable counts and scope; it is part of the authenticated data too.
  if (manifestRootSha256(manifest.body) !== manifest.rootSha256) throw new ExportFileError("damaged");
  const aad = buildExportAad(format, exportId, scope, snapshot, manifest.body, manifest.rootSha256);
  try {
    return await decryptExportPayload({ ...encryption, payload }, passphrase, aad);
  } catch (error: unknown) {
    if (error instanceof ExportDecryptError) throw new ExportFileError(error.reason);
    throw error;
  }
}
