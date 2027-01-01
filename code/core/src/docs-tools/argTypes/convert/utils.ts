const QUOTE_REGEX = /^['"]|['"]$/g;
export const trimQuotes = (str: string) => str.replace(QUOTE_REGEX, '');
export const includesQuotes = (str: string) => QUOTE_REGEX.test(str);
export const parseLiteral = (str: string): string | number | boolean | null => {
  if (str === 'null') {
    return null;
  }
  if (str === 'true' || str === 'false') {
    return str === 'true';
  }
  const trimmedValue = trimQuotes(str);

  return includesQuotes(str) || Number.isNaN(Number(trimmedValue))
    ? trimmedValue
    : Number(trimmedValue);
};
