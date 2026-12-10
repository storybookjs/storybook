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
      return markupOf(originalCode, storyAttributTemplateSnippetBlock.body.nodes);
    }

    // defineMeta({ render: snippet })
    const metaRenderSnippetBlock = findMetaRenderSnippetBlock({
      nodes: svelte,
      filename,
    });

    if (metaRenderSnippetBlock) {
      return markupOf(originalCode, metaRenderSnippetBlock.body.nodes);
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
    return markupOf(originalCode, storyChildrenSnippetBlock.body.nodes);
  }

  // <Story asChild>...</Story>
  const asChild =
    params.asChild ?? extractStoryAttributesNodes({ component, attributes: ['asChild'] }).asChild;

  const children = component.fragment.nodes;

  if (asChild) {
    return markupOf(originalCode, children);
  }

  // <Story>...</Story>, where the content becomes the children of the meta component
  const defineMetaComponentValue = getDefineMetaComponentValue({
    nodes: svelte,
    filename,
  });

  // If there's no component defined in defineMeta, return the raw code directly
  // This handles static templates without a component wrapper
  if (!defineMetaComponentValue) {
    return markupOf(originalCode, children);
  }

  const componentName = getDefineMetaComponentName(defineMetaComponentValue);

  return `<${componentName} {...args}>\n${markupOf(originalCode, children, '  ')}\n</${componentName}>`;
}

type AstNode = { type?: string; name?: string; start: number; end: number; value?: unknown };

// The markup of `nodes` without the indentation its lines share, each line after `indent`. A line
// that starts inside a string, the text of an attribute or of a `<pre>` keeps its own: its spaces
// are part of that value.
function markupOf(originalCode: string, nodes: SvelteAST.Fragment['nodes'], indent = '') {
  const values: AstNode[] = [];
  const seen = new Set<object>();
  const walk = (value: unknown) => {
    if (!value || typeof value !== 'object' || seen.has(value)) {
      return;
    }
    seen.add(value);
    const node = value as AstNode;
    if (
      node.type === 'TemplateElement' ||
      (node.type === 'Literal' && typeof node.value === 'string')
    ) {
      values.push(node);
    } else if (node.type === 'Attribute' && Array.isArray(node.value)) {
      values.push(...(node.value as AstNode[]).filter(({ type }) => type === 'Text'));
    } else if (node.type === 'RegularElement' && /^(pre|textarea)$/.test(node.name!)) {
      values.push(...(node as unknown as SvelteAST.RegularElement).fragment.nodes);
    }
    Object.values(value).forEach(walk);
  };
  walk(nodes);

  let at = nodes[0].start;
  const lines = originalCode
    .slice(at, nodes[nodes.length - 1].end)
    .split('\n')
    .map((text) => {
      // A value's `end` can be its closing quote or `${`, which a line can start with.
      const kept = values.some(({ start, end }) => start < at && at <= end);
      at += text.length + 1;
      return { text, kept };
    });
  // The first line starts where the markup does, as on the line of `<Story>`, so has no indentation.
  const shared = Math.min(
    ...lines
      .slice(1)
      .filter(({ text, kept }) => !kept && text.trim())
      .map(({ text }) => text.length - text.trimStart().length)
  );
  return lines
    .map(({ text, kept }, index) =>
      kept ? text : text.trim() ? indent + (index ? text.slice(shared) : text.trimStart()) : ''
    )
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}
