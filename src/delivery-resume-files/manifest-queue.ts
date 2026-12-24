// 清单读-改-写按目录串行：Agent 保存原始简历与用户重命名/设首选/删除并发时，后写者不得用旧快照
// 覆盖前者，已删除的文件也不得带着缺失数据复活；同一目录的多个仓库实例共享同一队列。
const pendingManifestChanges = new Map<string, Promise<void>>();

export function serializeManifestChange<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = pendingManifestChanges.get(key) ?? Promise.resolve();
  const next = previous.then(task, task);
  const marker = next.then(() => undefined, () => undefined);
  pendingManifestChanges.set(key, marker);
  return next.finally(() => {
    if (pendingManifestChanges.get(key) === marker) pendingManifestChanges.delete(key);
  });
}
