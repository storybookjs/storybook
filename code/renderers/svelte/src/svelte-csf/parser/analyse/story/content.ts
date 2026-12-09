import { dedent } from 'ts-dedent';

import {
  getDefineMetaComponentName,
  getDefineMetaComponentValue,
} from '../define-meta/component-identifier.ts';
import type { SvelteAST } from '../../ast.ts';
import type { extractSvelteASTNodes } from '../../extract/svelte/nodes.ts';
import { extractStoryTemplateSnippetBlock } from '../../extract/svelte/story/template.ts';
import {
  findMetaRenderSnippetBlock,
  findStoryAttributeTemplateSnippetBlock,
} from '../../extract/svelte/snippet-block.ts';
import { extractStoryAttributesNodes } from '../../extract/svelte/story/attributes.ts';

interface Params {
  nodes: {
    component: SvelteAST.Component;
    svelte: Awaited<ReturnType<typeof extractSvelteASTNodes>>;
  };
  // Overrides the `asChild` prop of the component, for a story that inherits it
  asChild?: boolean;
  originalCode: string;
  filename?: string;
}

export function getStoryContentRawCode(params: Params): string {
  const { nodes, originalCode, filename } = params;
  const { component, svelte } = nodes;

  // `<Story />` component is self-closing...
  if (component.fragment.nodes.length === 0) {
    // <Story template={snippet} />
    const storyAttributTemplateSnippetBlock = findStoryAttributeTemplateSnippetBlock({
      component,
      nodes: svelte,
      filename,
    });

    if (storyAttributTemplateSnippetBlock) {
      return getSnippetBlockBodyRawCode(originalCode, storyAttributTemplateSnippetBlock);
    }

    // defineMeta({ render: snippet })
    const metaRenderSnippetBlock = findMetaRenderSnippetBlock({
      nodes: svelte,
      filename,
    });

    if (metaRenderSnippetBlock) {
      return getSnippetBlockBodyRawCode(originalCode, metaRenderSnippetBlock);
    }

    // <Story /> with no template and no meta render
    const defineMetaComponentValue = getDefineMetaComponentValue({
      nodes: svelte,
      filename,
    });

    // NOTE: It should never be `undefined` in this particular case, otherwise Storybook wouldn't know what to render.
    return `<${getDefineMetaComponentName(defineMetaComponentValue)} {...args} />`;
  }

  // <Story>{#snippet template(args)}...{/snippet}</Story>
  const storyChildrenSnippetBlock = extractStoryTemplateSnippetBlock(component);

  if (storyChildrenSnippetBlock) {
    return getSnippetBlockBodyRawCode(originalCode, storyChildrenSnippetBlock);
  }

  // <Story asChild>...</Story>
  const asChild =
    params.asChild ?? extractStoryAttributesNodes({ component, attributes: ['asChild'] }).asChild;

  const rawCode = markupOf(originalCode, component.fragment.nodes);

  if (asChild) {
    return rawCode;
  }

  // <Story>...</Story>, where the content becomes the children of the meta component
  const defineMetaComponentValue = getDefineMetaComponentValue({
    nodes: svelte,
    filename,
  });

  // If there's no component defined in defineMeta, return the raw code directly
  // This handles static templates without a component wrapper
  if (!defineMetaComponentValue) {
    return rawCode;
  }

  const componentName = getDefineMetaComponentName(defineMetaComponentValue);

  return dedent(`<${componentName} {...args}>
    ${rawCode}
  </${componentName}>`).trim();
}

function getSnippetBlockBodyRawCode(originalCode: string, node: SvelteAST.SnippetBlock) {
  return markupOf(originalCode, node.body.nodes);
}

type Node = { type?: string; start: number; end: number; value?: unknown };

// The markup of `nodes`, without the indentation its lines share. A line that starts inside a
// string or the text of an attribute keeps its own: its spaces are part of that value.
function markupOf(originalCode: string, nodes: SvelteAST.Fragment['nodes']) {
  const start = nodes[0].start;
  const code = originalCode.slice(start, nodes[nodes.length - 1].end);
  const values: Node[] = [];
  const seen = new Set<object>();
  const walk = (value: unknown) => {
    if (!value || typeof value !== 'object' || seen.has(value)) {
      return;
    }
    seen.add(value);
    const node = value as Node;
    if (
      node.type === 'TemplateElement' ||
      (node.type === 'Literal' && typeof node.value === 'string')
    ) {
      values.push(node);
    } else if (node.type === 'Attribute' && Array.isArray(node.value)) {
      values.push(...(node.value as Node[]).filter(({ type }) => type === 'Text'));
    }
    Object.values(value).forEach(walk);
  };
  walk(nodes);

  let at = start;
  const lines = code.split('\n').map((text) => {
    const line = { text, inValue: values.some((value) => value.start < at && at < value.end) };
    at += text.length + 1;
    return line;
  });
  const indents = lines
    .filter(({ text, inValue }) => !inValue && text.trim())
    .map(({ text }) => text.length - text.trimStart().length);
  const indent = indents.length > 0 ? Math.min(...indents) : 0;
  return lines
    .map(({ text, inValue }) => (inValue ? text : text.slice(Math.min(indent, text.length))))
    .join('\n')
    .trim();
}
