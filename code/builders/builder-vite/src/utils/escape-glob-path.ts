export function escapeLiteralGlobPath(filePath: string): string {
  return filePath.replace(/[()[\]{}!*?|+@]/g, '\\$&');
}
