/** Why a chosen file could not be read, in words for the person who chose it. */
export type FileParseKind = "pdf" | "docx";

/** Word's old .doc format, and a .docx protected by a password, both start with these bytes. */
const COMPOUND_FILE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export function readableParseError(
  kind: FileParseKind,
  filename: string,
  content: Uint8Array,
  cause: unknown,
): Error {
  return new Error(reason(kind, filename, content, cause), { cause });
}

function reason(kind: FileParseKind, filename: string, content: Uint8Array, cause: unknown): string {
  if (kind === "docx") {
    return COMPOUND_FILE.equals(content.subarray(0, COMPOUND_FILE.length))
      ? `“${filename}”设有密码，或是旧版 Word 文件。请在 Word 中另存为不带密码的 .docx，再重新选择`
      : `“${filename}”不是有效的 DOCX，或文件已损坏`;
  }
  return cause instanceof Error && cause.name === "PasswordException"
    ? `“${filename}”设有打开密码，无法读取。请另存一份不带密码的文件，再重新选择`
    : `“${filename}”不是有效的 PDF，或文件已损坏`;
}
