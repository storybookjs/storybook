import { normalize, relative } from 'pathe';

// In the story index's form: './src/Foo.stories.js' or '../src/Foo.stories.js'
export function toImportPath(path: string): string {
  const relativePath = normalize(relative(process.cwd(), path));
  return relativePath.startsWith('../') ? relativePath : `./${relativePath}`;
}
