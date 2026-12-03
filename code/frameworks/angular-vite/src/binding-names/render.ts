import { ANGULAR_ARGS_DECLARATION_HEADER } from 'storybook/internal/common';
import type { DocgenPayload } from 'storybook/internal/types';

import { isAbsolute, join, relative } from 'pathe';

import type { AngularBindingNamesDeclaration } from '../docgen/build-docgen.ts';
import { BINDING_NAMES_KEY } from './key.ts';

export interface ConfigLocation {
  configDir: string;
  workingDir: string;
}

const identifier = /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u;
const isIdentifier = (value: unknown): value is string =>
  typeof value === 'string' && identifier.test(value);

// A line break would end the string literal the text is written into.
const isOneLine = (value: unknown): value is string =>
  typeof value === 'string' && !/[\r\n\u2028\u2029]/.test(value);

const isNames = (value: unknown): value is Record<string, string> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.entries(value).every(([field, name]) => isOneLine(field) && isOneLine(name));

const readDeclaration = (value: unknown): AngularBindingNamesDeclaration | undefined => {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const { module, exportName, className, typeParameters, names } = value as Record<string, unknown>;
  return isOneLine(module) &&
    !isAbsolute(module) &&
    isIdentifier(exportName) &&
    isIdentifier(className) &&
    Array.isArray(typeParameters) &&
    typeParameters.every(isIdentifier) &&
    isNames(names)
    ? { module, exportName, className, typeParameters, names }
    : undefined;
};

export function latestBindingNames(
  previous: ReadonlyMap<string, AngularBindingNamesDeclaration>,
  components: Record<string, DocgenPayload>
): Map<string, AngularBindingNamesDeclaration> {
  const latest = new Map<string, AngularBindingNamesDeclaration>();
  for (const payload of Object.values(components)) {
    const declaration =
      payload.error || payload.detail === 'basic'
        ? previous.get(payload.id)
        : readDeclaration(payload.angularBindingNames);
    if (declaration) {
      latest.set(payload.id, declaration);
    }
  }
  return latest;
}

const compare = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

const quote = (text: string) => `'${text.replace(/[\\']/g, '\\$&')}'`;

const specifierOf = (module: string, { configDir, workingDir }: ConfigLocation) => {
  const path = relative(configDir, join(workingDir, module)).replace(/\.[cm]?[jt]sx?$/, '');
  return path.startsWith('.') ? path : `./${path}`;
};

const renderInterface = (declaration: AngularBindingNamesDeclaration) => {
  const isDefault = declaration.exportName === 'default';
  const name = isDefault ? declaration.className : declaration.exportName;
  const typeParameters = declaration.typeParameters.length
    ? `<${declaration.typeParameters.join(', ')}>`
    : '';
  const names = Object.entries(declaration.names)
    .sort(([left], [right]) => compare(left, right))
    .map(
      ([field, bound]) => `      ${isIdentifier(field) ? field : quote(field)}: ${quote(bound)};\n`
    );
  return {
    name,
    isDefault,
    text:
      `  ${isDefault ? 'export default ' : ''}interface ${name}${typeParameters} {\n` +
      `    readonly '${BINDING_NAMES_KEY}'?: AngularBindingNames<{${names.length ? `\n${names.join('')}    ` : ''}}>;\n` +
      `  }\n`,
  };
};

export function renderBindingNames(
  declarations: readonly AngularBindingNamesDeclaration[],
  location: ConfigLocation
): string {
  if (!declarations.some(({ names }) => Object.keys(names).length > 0)) {
    return ANGULAR_ARGS_DECLARATION_HEADER;
  }

  const interfaces = declarations
    .map((declaration) => ({
      specifier: specifierOf(declaration.module, location),
      ...renderInterface(declaration),
    }))
    .sort(
      (left, right) =>
        compare(left.specifier, right.specifier) ||
        compare(left.name, right.name) ||
        Number(left.isDefault) - Number(right.isDefault) ||
        compare(left.text, right.text)
    );

  const blocks = new Map<string, typeof interfaces>();
  for (const candidate of interfaces) {
    const block = blocks.get(candidate.specifier) ?? [];
    blocks.set(candidate.specifier, block);
    // Two story files can document one class, and a class can be a named and the default export.
    // TypeScript rejects a named and a default interface of one name in one block (TS2652).
    const isDeclared = block.some(
      (kept) => kept.name === candidate.name || (kept.isDefault && candidate.isDefault)
    );
    if (!isDeclared) {
      block.push(candidate);
    }
  }

  return [
    ANGULAR_ARGS_DECLARATION_HEADER,
    ...Array.from(
      blocks,
      ([specifier, block]) =>
        `\ndeclare module ${quote(specifier)} {\n${block.map(({ text }) => text).join('')}}\n`
    ),
  ].join('');
}

const comparable = (text: string) =>
  text.replace(/'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|[\s;]+/g, (_token, single, double) =>
    single !== undefined || double !== undefined
      ? `'${(single ?? double).replace(/\\(.)/g, '$1')}'`
      : ''
  );

export const sameDeclarations = (left: string, right: string): boolean =>
  comparable(left) === comparable(right);
