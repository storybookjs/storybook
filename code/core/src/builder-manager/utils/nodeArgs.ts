function splitLongFlag(arg: string): string[] {
  const match = arg.match(/^(--[^=]+)=(.*)$/);
  return match ? [match[1], match[2]] : [arg];
}

// Mirrors Node's NODE_OPTIONS parsing: whitespace separates options, double quotes group a value
// (and are dropped), and a backslash escapes the next character inside quotes.
function tokenizeNodeOptions(nodeOptions: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let hasToken = false;
  let inQuotes = false;
  for (let i = 0; i < nodeOptions.length; i++) {
    const char = nodeOptions[i];
    if (inQuotes && char === '\\' && i + 1 < nodeOptions.length) {
      current += nodeOptions[++i];
    } else if (char === '"') {
      inQuotes = !inQuotes;
      hasToken = true;
    } else if (!inQuotes && /\s/.test(char)) {
      if (hasToken) {
        tokens.push(current);
      }
      current = '';
      hasToken = false;
    } else {
      current += char;
      hasToken = true;
    }
  }
  if (hasToken) {
    tokens.push(current);
  }
  return tokens;
}

export function getNodeExecArgs(
  execArgv: string[] = process.execArgv,
  nodeOptions: string | undefined = process.env.NODE_OPTIONS
): string[] {
  const nodeOptionsTokens = tokenizeNodeOptions(nodeOptions ?? '');
  return [...execArgv, ...nodeOptionsTokens].flatMap((arg) => splitLongFlag(arg));
}
