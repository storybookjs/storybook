import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { getProjectRoot } from 'storybook/internal/common';
import { parseModule, staticKey } from 'storybook/internal/csf-tools';

import {
  NodeTypes,
  parse as parseTemplate,
  type ElementNode,
  type TemplateChildNode,
} from '@vue/compiler-dom';
import { dirname, join, resolve } from 'pathe';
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
    /<slot[\s/>]|<template\b[^>]*\b(?:src|lang)\s*=/.test(source)
  ) {
    mergeTemplateSlots(sfcMeta, collectTemplateSlots(filename, source));
  }
}

function collectTemplateSlots(filename: string, source: string): TemplateSlot[] {
  const template = parseTemplate(source, {
    parseMode: 'sfc',
    comments: true,
    // A malformed template should not fail the rest of the docgen.
    onError: () => {},
  }).children.find(
    (node): node is ElementNode => node.type === NodeTypes.ELEMENT && node.tag === 'template'
  );
  if (!template) {
    return [];
  }

  const src = attributeValue(template, 'src');
  const lang = attributeValue(template, 'lang') ?? 'html';
  if (lang !== 'html' && lang !== 'pug') {
    return [];
  }
  if (!src && lang === 'html') {
    return slotsIn(template.children);
  }

  const templateFile = src ? resolve(dirname(filename), src) : filename;
  const content = src ? readFileSync(templateFile, 'utf-8') : (template.innerLoc?.source ?? '');
  const html = lang === 'pug' ? renderPug(templateFile, content) : content;
  return slotsIn(parseTemplate(html, { comments: true, onError: () => {} }).children);
}

function attributeValue(element: ElementNode, name: string): string | undefined {
  const attribute = element.props.find(
    (prop) => prop.type === NodeTypes.ATTRIBUTE && prop.name === name
  );
  return attribute?.type === NodeTypes.ATTRIBUTE ? attribute.value?.content : undefined;
}

// `pug` is the project's own install, needed by its Vue build, not a dependency of this package.
function renderPug(filename: string, content: string): string {
  const pug: typeof import('pug') = requireFromProject(filename, 'pug');
  const lines = content.split('\n');
  const indent = Math.min(
    ...lines.filter((line) => line.trim()).map((line) => line.length - line.trimStart().length)
  );
  return pug.render(lines.map((line) => line.slice(indent)).join('\n'), {
    doctype: 'html',
    filename,
  });
}

function requireFromProject<T>(filename: string, id: string): T {
  try {
    return createRequire(filename)(id);
  } catch {
    return createRequire(join(getProjectRoot(), 'package.json'))(id);
  }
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
