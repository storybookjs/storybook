import type {
  Declaration,
  ExportDefaultDeclaration,
  ExportNamedDeclaration,
  Pattern,
  Program,
} from 'estree';
import MagicString from 'magic-string';

import { outerSpan, parseModule } from '../csf-tools/estree/ast.ts';
import { type Positioned, getArbitraryModuleIdentifier } from './esmWalker.ts';

export const __STORYBOOK_GLOBAL_THIS_ACCESSOR__ = '__vitest_mocker__';

/** The parts of a TypeScript enum used here, which estree has no type for. */
interface TSEnumDeclaration {
  type: 'TSEnumDeclaration';
  id: { name: string };
}

const isTypeExport = (node: object) => 'exportKind' in node && node.exportKind === 'type';

/** Mock the exports of a module. The file name picks the grammar it is parsed with. */
export function getAutomockCode(originalCode: string, isSpy: boolean, fileName?: string) {
  const mocked = automockModule(originalCode, isSpy ? 'autospy' : 'automock', fileName, {
    globalThisAccessor: JSON.stringify(__STORYBOOK_GLOBAL_THIS_ACCESSOR__),
  });
  return mocked;
}

// TODO: Remove as soon as https://github.com/vitest-dev/vitest/pull/8301 is released and we use it
/**
 * Copyright (c) Vitest
 * https://github.com/vitest-dev/vitest/blob/v3.2.4/packages/mocker/src/node/automockPlugin.ts#L36C17-L36C31
 * MIT License
 *
 * Copyright (c) 2021-Present Vitest Team
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
function automockModule(
  code: string,
  mockType: 'automock' | 'autospy',
  fileName: string | undefined,
  options: any = {}
): MagicString {
  const globalThisAccessor =
    options.globalThisAccessor || JSON.stringify(__STORYBOOK_GLOBAL_THIS_ACCESSOR__);
  // Edits apply at the parsed offsets, which index the code with `\n` line endings.
  const { code: text, program } = parseModule(code, fileName);
  const ast = program as unknown as Program;

  const m = new MagicString(text);

  const allSpecifiers: { name: string; alias?: string }[] = [];
  let importIndex = 0;
  for (const _node of ast.body) {
    // Vite passes the TypeScript source, where types and `declare` have no value to mock.
    if (isTypeExport(_node)) {
      continue;
    }

    if (_node.type === 'ExportAllDeclaration') {
      throw new Error(
        `automocking files with \`export *\` is not supported in browser mode because it cannot be statically analysed`
      );
    }

    if (_node.type === 'ExportNamedDeclaration') {
      const node = _node as Positioned<ExportNamedDeclaration>;
      const declaration = node.declaration as Declaration | TSEnumDeclaration | null; // export const name

      function traversePattern(expression: Pattern) {
        // export const test = '1'
        if (expression.type === 'Identifier') {
          allSpecifiers.push({ name: expression.name });
        }
        // export const [test, ...rest] = [1, 2, 3]
        else if (expression.type === 'ArrayPattern') {
          expression.elements.forEach((element) => {
            if (!element) {
              return;
            }
            traversePattern(element);
          });
        } else if (expression.type === 'ObjectPattern') {
          expression.properties.forEach((property) => {
            // export const { ...rest } = {}
            if (property.type === 'RestElement') {
              traversePattern(property);
            }
            // export const { test, test2: alias } = {}
            else if (property.type === 'Property') {
              traversePattern(property.value);
            } else {
              property satisfies never;
            }
          });
        } else if (expression.type === 'RestElement') {
          traversePattern(expression.argument);
        }
        // export const { a = 1 } = {}
        else if (expression.type === 'AssignmentPattern') {
          traversePattern(expression.left);
        }
        // const test = thing.func()
        // cannot be used in export
        else if (expression.type === 'MemberExpression') {
          throw new Error(`MemberExpression is not supported. Please open a new bug report.`);
        } else {
          expression satisfies never;
        }
      }

      if (declaration) {
        if (declaration.type === 'FunctionDeclaration') {
          allSpecifiers.push({ name: declaration.id.name });
        } else if (declaration.type === 'VariableDeclaration') {
          declaration.declarations.forEach((declaration) => {
            traversePattern(declaration.id);
          });
        } else if (declaration.type === 'ClassDeclaration') {
          allSpecifiers.push({ name: declaration.id.name });
        } else if (declaration.type === 'TSEnumDeclaration') {
          const { name } = declaration.id;
          // Enums with the same name merge into one export.
          if (!allSpecifiers.some((specifier) => specifier.name === name)) {
            allSpecifiers.push({ name });
          }
        } else {
          declaration satisfies never;
        }
        m.remove(node.start, (declaration as Positioned<Declaration>).start);
      }

      const specifiers = (node.specifiers || []).filter((specifier) => !isTypeExport(specifier));
      const source = node.source;

      if (!source && specifiers.length) {
        specifiers.forEach((specifier) => {
          allSpecifiers.push({
            alias: getArbitraryModuleIdentifier(specifier.exported),
            name: getArbitraryModuleIdentifier(specifier.local),
          });
        });
        m.remove(node.start, node.end);
      } else if (source && specifiers.length) {
        const importNames: [string, string][] = [];

        specifiers.forEach((specifier) => {
          const importedName = `__vitest_imported_${importIndex++}__`;
          importNames.push([getArbitraryModuleIdentifier(specifier.local), importedName]);
          allSpecifiers.push({
            name: importedName,
            alias: getArbitraryModuleIdentifier(specifier.exported),
          });
        });

        const importString = `import { ${importNames
          .map(([name, alias]) => `${name} as ${alias}`)
          .join(', ')} } from '${source.value}'`;

        m.overwrite(node.start, node.end, importString);
      }
    }
    if (_node.type === 'ExportDefaultDeclaration') {
      const node = _node as Positioned<ExportDefaultDeclaration>;
      allSpecifiers.push({ name: '__vitest_default', alias: 'default' });
      m.overwrite(
        node.start,
        outerSpan(node.declaration as Positioned<typeof node.declaration>).start,
        `const __vitest_default = `
      );
    }
  }
  const moduleObject = `
const __vitest_current_es_module__ = {
  __esModule: true,
  ${allSpecifiers.map(({ name }) => `["${name}"]: ${name},`).join('\n  ')}
}
const __vitest_mocked_module__ = globalThis[${globalThisAccessor}].mockObject(__vitest_current_es_module__, "${mockType}")
`;

  // Register module mock spies in the global registry so that clearAllMocks/resetAllMocks/
  // restoreAllMocks from storybook/test can find and clear them. This is needed because the
  // module mocker may use a different @vitest/spy instance than the one bundled with storybook/test.
  const spyRegistration = `
if (!globalThis.__STORYBOOK_MODULE_MOCK_SPIES__) { globalThis.__STORYBOOK_MODULE_MOCK_SPIES__ = new Set(); }
for (const __vitest_key__ of Object.keys(__vitest_mocked_module__)) {
  const __vitest_val__ = __vitest_mocked_module__[__vitest_key__];
  if (__vitest_val__ && typeof __vitest_val__ === "function" && __vitest_val__._isMockFunction === true) {
    globalThis.__STORYBOOK_MODULE_MOCK_SPIES__.add(__vitest_val__);
  }
}
`;

  const assigning = allSpecifiers
    .map(({ name }, index) => {
      return `const __vitest_mocked_${index}__ = __vitest_mocked_module__["${name}"]`;
    })
    .join('\n');

  const redeclarations = allSpecifiers
    .map(({ name, alias }, index) => {
      return `  __vitest_mocked_${index}__ as ${alias || name},`;
    })
    .join('\n');
  const specifiersExports = `
export {
${redeclarations}
}
`;
  m.append(moduleObject + spyRegistration + assigning + specifiersExports);
  return m;
}
