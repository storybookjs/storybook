import { readFile } from 'node:fs/promises';

// A text check, because loading the parser costs about 5 ms in commands that parse nothing else.
const DEFINES_GLOBALS =
  /\bexport\s+const\s+(?:globals|globalTypes)\b|\b(?:globals|globalTypes)['"]?\s*:/;

export async function getPreviewUsesGlobals(previewConfig: string): Promise<boolean> {
  return DEFINES_GLOBALS.test(await readFile(previewConfig, 'utf8'));
}
