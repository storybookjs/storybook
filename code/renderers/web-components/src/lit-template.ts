// As wide as the `${` and `}` they become, so layout measures the printed code. Unicode
// noncharacters, which no arg value holds.
export const EXPRESSION_OPEN = '$\uFDD0';
export const EXPRESSION_CLOSE = '\uFDD1';

export const litExpression = (code: string): string =>
  `${EXPRESSION_OPEN}${code}${EXPRESSION_CLOSE}`;

export const escapeTemplateText = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

// Escapes the markup's text; each `litExpression` becomes `${code}`, unescaped.
export function litTemplate(markup: string): string {
  const parts = markup.split(EXPRESSION_OPEN).map((part, index) => {
    if (index === 0) {
      return escapeTemplateText(part);
    }
    const end = part.indexOf(EXPRESSION_CLOSE);
    return `\${${part.slice(0, end)}}${escapeTemplateText(part.slice(end + 1))}`;
  });
  return `html\`${parts.join('')}\``;
}
