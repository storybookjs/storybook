import { print } from 'esrap';
import ts from 'esrap/languages/ts';
import type MagicString from 'magic-string';

import { replaceDefineMetaArgument } from './replace-argument.ts';
import { insertDefineMetaParameters } from './insert-parameters.ts';

import { STORYBOOK_META_IDENTIFIER } from '../../../constants.ts';
import { createASTIdentifier, span, type ESTreeAST } from '../../../parser/ast.ts';
import type { CompiledASTNodes } from '../../../parser/extract/compiled/nodes.ts';
import type { SvelteASTNodes } from '../../../parser/extract/svelte/nodes.ts';

interface Params {
  code: MagicString;
  nodes: {
    compiled: CompiledASTNodes;
    svelte: SvelteASTNodes;
  };
  filename?: string;
}

export function transformDefineMeta(params: Params): void {
  const { code, nodes, filename } = params;

  insertDefineMetaParameters({ nodes, filename });

  if (nodes.compiled.isFactory) {
    transformFactoryMeta(params);
    return;
  }

  const metaObjectExpression = replaceDefineMetaArgument({ nodes, filename });
  const metaVariableDeclaration = createMetaVariableDeclaration({
    init: metaObjectExpression,
  });

  const { compiled } = nodes;
  const { defineMetaVariableDeclaration } = compiled;
  const { start, end } = span(defineMetaVariableDeclaration);

  code.update(start, end, print(defineMetaVariableDeclaration, ts()).code);
  code.appendLeft(start, print(metaVariableDeclaration, ts()).code + '\n');
}

// Names the meta `$__meta`, unless the file already does, so that the stories can call `meta.story()`
function transformFactoryMeta(params: Params): void {
  const { code, nodes } = params;
  const { defineMetaVariableDeclaration, metaIdentifier } = nodes.compiled;
  const { start, end } = span(defineMetaVariableDeclaration);
  const [declarator] = defineMetaVariableDeclaration.declarations;
  let printed = '';

  if (!metaIdentifier && declarator.init) {
    printed += print(createMetaVariableDeclaration({ init: declarator.init }), ts()).code + '\n';
    declarator.init = createASTIdentifier(STORYBOOK_META_IDENTIFIER);
  }

  code.update(start, end, printed + print(defineMetaVariableDeclaration, ts()).code);
}

// Names the meta `$__meta`, unless the file already does, so that the stories can call `meta.story()`
function transformFactoryMeta(params: Params): void {
  const { code, nodes } = params;
  const { defineMetaVariableDeclaration, metaIdentifier } = nodes.compiled;
  const { start, end } = defineMetaVariableDeclaration;
  const [declarator] = defineMetaVariableDeclaration.declarations;
  let printed = '';

  if (!metaIdentifier && declarator.init) {
    printed += print(createMetaVariableDeclaration({ init: declarator.init })).code + '\n';
    declarator.init = createASTIdentifier(STORYBOOK_META_IDENTIFIER);
  }

  code.update(start as number, end as number, printed + print(defineMetaVariableDeclaration).code);
}

export function createMetaVariableDeclaration({
  init,
}: {
  init: ESTreeAST.Expression;
}): ESTreeAST.VariableDeclaration {
  return {
    type: 'VariableDeclaration',
    kind: 'const',
    declarations: [
      {
        type: 'VariableDeclarator',
        id: createASTIdentifier(STORYBOOK_META_IDENTIFIER),
        init,
      },
    ],
  };
}
