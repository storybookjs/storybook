// Escapes text for a template literal, where `\`, `` ` `` and `${` are code.
export const escapeTemplateText = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
