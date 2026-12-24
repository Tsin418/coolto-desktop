export const MAX_MATERIAL_CHARS = 180_000;

export function unpacksTooLarge(filename: string): Error {
  return new Error(`“${filename}”展开后的内容太多，请拆分成几份再添加`);
}

export function tooMuchText(): Error {
  return new Error(`材料文本超过 ${MAX_MATERIAL_CHARS.toLocaleString()} 字符，请拆分后上传`);
}
