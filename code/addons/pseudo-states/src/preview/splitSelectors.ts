const isAtRule = (selector: string) => selector.indexOf('@') === 0;

export const selectorLiteralPattern = /\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g;

export const splitSelectors = (selectors: string) => {
  if (isAtRule(selectors)) {
    return [selectors];
  }

  const result = [];
  let parentheses = 0;
  let brackets = 0;
  let start = 0;
  const literals = selectors.matchAll(selectorLiteralPattern);
  let literal = literals.next().value;

  for (let i = 0, len = selectors.length; i < len; i++) {
    if (i === literal?.index) {
      i += literal[0].length - 1;
      literal = literals.next().value;
      continue;
    }

    const char = selectors[i];
    if (char === '(') {
      parentheses += 1;
    } else if (char === ')') {
      parentheses -= 1;
    } else if (char === '[') {
      brackets += 1;
    } else if (char === ']') {
      brackets -= 1;
    } else if (char === ',') {
      if (!parentheses && !brackets) {
        result.push(selectors.slice(start, i).trim());
        start = i + 1;
      }
    }
  }

  result.push(selectors.slice(start).trim());
  return result;
};
