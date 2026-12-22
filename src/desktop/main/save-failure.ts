/** Why a file the user is saving was not written, in words that say what to do. */
export function saveFailure(error: unknown): string {
  const { code, syscall } = (error && typeof error === "object" ? error : {}) as NodeJS.ErrnoException;
  if (code === "EEXIST") return "那里已经有同名文件，请换一个名字";
  if (code === "ENOSPC") return "磁盘空间不足，没有存成";
  // Windows answers EPERM, not EBUSY, when the file to replace is open in another program.
  if (code === "EBUSY" || (syscall === "rename" && (code === "EPERM" || code === "EACCES"))) {
    return "同名文件正被其他程序打开，请先关闭它或换一个名字";
  }
  return "没有存成，请换一个文件夹再试";
}
