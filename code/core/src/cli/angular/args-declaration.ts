import {
  ANGULAR_ARGS_DECLARATION_FILE,
  ANGULAR_ARGS_DECLARATION_REFERENCE,
  referencesAngularArgsDeclaration,
} from 'storybook/internal/common';

import { normalize } from 'pathe';

import { editJsonText, parseJsonText } from './helpers.ts';

export function referenceArgsDeclaration(previewSource: string): string {
  return referencesAngularArgsDeclaration(previewSource)
    ? previewSource
    : `${ANGULAR_ARGS_DECLARATION_REFERENCE}\n${previewSource}`;
}

/**
 * Add the Angular args declaration to the `files` of the tsconfig in the config directory, keeping
 * the comments and the formatting of the text.
 *
 * @throws When the text is not a JSON object with comments, or its `files` is not an array.
 */
export function listArgsDeclaration(tsconfigText: string): string {
  const tsconfig = parseJsonText(tsconfigText);
  if (typeof tsconfig !== 'object' || tsconfig === null || Array.isArray(tsconfig)) {
    throw new SyntaxError('A tsconfig has to be an object');
  }
  const { files = [] } = tsconfig as { files?: unknown };
  if (!Array.isArray(files)) {
    throw new SyntaxError('The "files" of a tsconfig have to be an array');
  }
  return files.some(
    (file) => typeof file === 'string' && normalize(file) === ANGULAR_ARGS_DECLARATION_FILE
  )
    ? tsconfigText
    : editJsonText(tsconfigText, ['files', -1], `./${ANGULAR_ARGS_DECLARATION_FILE}`);
}
