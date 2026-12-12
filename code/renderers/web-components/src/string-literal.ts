const STRING_ESCAPES: Record<string, string> = {
  '\\': '\\\\',
  "'": "\\'",
  '\n': '\\n',
  '\r': '\\r',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

// `value` as a single-quoted JavaScript string on one line.
export const stringLiteral = (value: string): string =>
  `'${value.replace(/[\\'\n\r\u2028\u2029]/g, (char) => STRING_ESCAPES[char]!)}'`;
