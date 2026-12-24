const formats = new Map<string, Intl.DateTimeFormat>();

/**
 * `toLocaleDateString` builds a formatter on every call, which a board of hundreds of cards pays
 * again after each save. One is kept per language, wording and time zone offset.
 */
export function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale} ${new Date().getTimezoneOffset()} ${JSON.stringify(options)}`;
  let format = formats.get(key);
  if (!format) formats.set(key, format = new Intl.DateTimeFormat(locale, options));
  return format;
}
