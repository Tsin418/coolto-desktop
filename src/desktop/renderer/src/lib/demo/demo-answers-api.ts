import type { AnswersDesktopApi, CommonAnswer } from "../../../../shared/types/answers.js";

export function createDemoAnswersApi(): AnswersDesktopApi {
  let items: CommonAnswer[] = [];
  return {
    list: async () => structuredClone(items),
    save: async ({ updatedAt: _before, ...input }) => {
      const saved = { ...input, id: input.id ?? crypto.randomUUID(), updatedAt: new Date().toISOString() };
      items = [...items.filter((item) => item.id !== saved.id), saved];
      return saved;
    },
    remove: async (id) => { items = items.filter((item) => item.id !== id); },
    draft: async () => { throw new Error("Browser Demo 不连接模型服务"); },
  };
}
