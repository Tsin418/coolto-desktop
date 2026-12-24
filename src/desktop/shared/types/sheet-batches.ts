/** An application that a table import created, as it was when the import was done with it. */
export interface SheetImportItem {
  id: string;
  label: string;
  /** What it looked like then; "" if that could not be read, and such a one is never deleted. */
  stamp: string;
  /** Its job, when a table import brought that in: it goes with the last record that names it. */
  job?: string;
}

export interface SheetImportBatch {
  id: string;
  createdAt: string;
  items: SheetImportItem[];
}

/** The latest imports, kept on this computer so that they can still be taken back after a restart. */
export interface SheetImportBatchesApi {
  list(): Promise<SheetImportBatch[]>;
  record(input: { batchId: string; item: SheetImportItem }): Promise<void>;
  /** Drops records that need no undo any more; a batch without records goes with them. */
  forget(input: { batchId: string; ids: string[] }): Promise<void>;
}
