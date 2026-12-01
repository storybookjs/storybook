import { parseModule, staticKey } from 'storybook/internal/csf-tools';

import {
  NodeTypes,
  parse as parseTemplate,
  type ElementNode,
  type TemplateChildNode,
} from '@vue/compiler-dom';
import type { ComponentMeta, SlotMeta } from 'vue-component-meta';

type TemplateSlot = {
  name: string;
  description: string;
  bindings: { name: string; type: string }[];
};

// The template of a `.vue` file belongs to its default export.
export function fillTemplateSlots(
  filename: string,
  source: string | undefined,
  entries: { name: string; meta: ComponentMeta }[]
): void {
  const sfcMeta = entries.find((entry) => entry.name === 'default')?.meta;
  if (
    source &&
    filename.endsWith('.vue') &&
    sfcMeta &&
    (sfcMeta.slots.length === 0 || sfcMeta.slots.some((slot) => !slot.description)) &&
    /<slot[\s/>]/.test(source)
  ) {
    mergeTemplateSlots(sfcMeta, collectTemplateSlots(source));
  }
}

function collectTemplateSlots(source: string): TemplateSlot[] {
  const template = parseTemplate(source, {
    parseMode: 'sfc',
    comments: true,
    // A malformed template should not fail the rest of the docgen.
    onError: () => {},
  }).children.find(
    (node): node is ElementNode =>
      node.type === NodeTypes.ELEMENT &&
      node.tag === 'template' &&
      !node.props.some(
        (prop) =>
          prop.type === NodeTypes.ATTRIBUTE &&
          prop.name === 'lang' &&
          prop.value?.content !== 'html'
      )
  );
  return template ? slotsIn(template.children) : [];
}

function slotsIn(children: TemplateChildNode[]): TemplateSlot[] {
  return children.flatMap((node, index) => {
    if (node.type !== NodeTypes.ELEMENT) {
      return [];
    }
    const nested = slotsIn(node.children);
    const slot =
      node.tag === 'slot' ? readSlot(node, precedingSlotComment(children, index)) : undefined;
    return slot ? [slot, ...nested] : nested;
  });
}

function precedingSlotComment(siblings: TemplateChildNode[], index: number): string {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const sibling = siblings[cursor]!;
    if (sibling.type === NodeTypes.TEXT && !sibling.content.trim()) {
      continue;
    }
    if (sibling.type !== NodeTypes.COMMENT) {
      return '';
    }
    const content = sibling.content.trim();
    if (/^@slot\b/.test(content)) {
      return content.slice('@slot'.length);
    }
  }
  return '';
}

function readSlot(node: ElementNode, comment: string): TemplateSlot | undefined {
  const [description = '', ...bindingDocs] = comment.split(/^\s*@binding\b/m);
  const bindingTypes = new Map(
    bindingDocs.flatMap((doc) => {
      const match = doc.match(/^\s*\{(.+)\}\s+([\w$-]+)/);
      return match ? [[match[2]!, match[1]!.trim()] as const] : [];
    })
  );

  let name: string | undefined = 'default';
  const bindingNames: string[] = [];
  for (const prop of node.props) {
    if (prop.type === NodeTypes.ATTRIBUTE) {
      if (prop.name === 'name') {
        name = prop.value?.content || 'default';
      } else {
        bindingNames.push(prop.name);
      }
      continue;
    }
    if (prop.name !== 'bind') {
      continue;
    }
    const expression = prop.exp?.loc.source ?? '';
    if (!prop.arg) {
      bindingNames.push(...objectLiteralKeys(expression));
    } else if (prop.arg.type === NodeTypes.SIMPLE_EXPRESSION && prop.arg.isStatic) {
      if (prop.arg.content === 'name') {
        name = foldDynamicSlotName(expression);
      } else {
        bindingNames.push(prop.arg.content);
      }
    }
  }

  if (!name) {
    return undefined;
  }
  return {
    name,
    description: description.trim().replace(/\n\s*/g, '\n'),
    bindings: bindingNames.map((bindingName) => ({
      name: bindingName,
      type: bindingTypes.get(bindingName) ?? 'unknown',
    })),
  };
}

// `expr ?? 'literal'` folds to its literal; other dynamic names have no addressable story arg.
function foldDynamicSlotName(expression: string): string | undefined {
  const fallback = expression.match(/^\s*[\w$][\w$.]*\s*\?\?\s*(?:'([^']+)'|"([^"]+)")\s*$/);
  return fallback?.[1] || fallback?.[2];
}

function objectLiteralKeys(expression: string): string[] {
  try {
    const [statement] = parseModule(`(${expression}\n)`).program.body;
    const object = statement?.type === 'ExpressionStatement' ? statement.expression : undefined;
    return object?.type === 'ObjectExpression'
      ? object.properties.flatMap((property) => staticKey(property) ?? [])
      : [];
  } catch {
    return [];
  }
}

function mergeTemplateSlots(meta: ComponentMeta, slots: TemplateSlot[]): void {
  for (const slot of slots) {
    const existing = meta.slots.find((candidate) => candidate.name === slot.name);
    if (existing) {
      if (!existing.description && slot.description) {
        existing.description = slot.description;
      }
      continue;
    }

    const type =
      slot.bindings.length > 0
        ? `{ ${slot.bindings.map((binding) => `${binding.name}: ${binding.type}`).join('; ')} }`
        : '{}';
    meta.slots.push({
      name: slot.name,
      description: slot.description,
      type,
      schema: type,
      tags: [],
    } as unknown as SlotMeta);
  }
}
