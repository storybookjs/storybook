// A declaration, because TypeScript narrows after a call only to a declared function.
export function fail(
  message: string,
  { help, annotate = true }: { help?: string; annotate?: boolean } = {}
): never {
  const line = annotate && process.env.GITHUB_ACTIONS ? `::error::${message}` : message;
  console.error(help ? `${line}\n\n${help}` : line);
  process.exit(1);
}
