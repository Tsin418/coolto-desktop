import type { MaterialApi } from "@desktop/types/material";

const unsupported = async (): Promise<never> => {
  throw new Error("Demo 不支持「附件与材料」");
};

export function createDemoMaterialApi(): MaterialApi {
  return {
    select: unsupported,
    selectFile: unsupported,
    list: async () => [],
    get: async () => undefined,
    import: unsupported,
    readPicture: unsupported,
    cancelReadPicture: unsupported,
    processOcr: unsupported,
    cancelOcr: unsupported,
    confirmOcr: unsupported,
    prepareRelation: unsupported,
    approveRelation: unsupported,
    rejectRelation: unsupported,
    previewDelete: unsupported,
    cancelDelete: unsupported,
    confirmDelete: unsupported,
  };
}
