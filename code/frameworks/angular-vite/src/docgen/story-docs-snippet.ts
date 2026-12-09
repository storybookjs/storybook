// Wraps a story's template in the host component a reader would have to write to run it, so the
// snippet is copy-pasteable on its own. Server-side only: the preview renderer still emits the bare
// template, which is what the legacy runtime generator produced.
import type { MarkupRange } from 'storybook/internal/types';

import { escapeTemplateLiteral, indentLines, isValidIdentifier } from '../snippet-values.ts';

const HOST_SELECTOR = 'app-demo';
const HOST_CLASS = 'DemoComponent';

export interface HostComponentSnippetInput {
  /** Template the story renders, as `buildTemplate` or `buildComponentOutletTemplate` produced it. */
  template: string;
  /**
   * Local name the template and the `imports` array refer to the story's component by; absent
   * for a meta that names no component.
   */
  componentName: string | undefined;
  /** Import statement for the component; absent when it is declared in the story file itself. */
  componentImport?: string;
  /** Whether the template reaches the component through `*ngComponentOutlet` rather than a tag. */
  viaComponentOutlet: boolean;
  /**
   * `false` for a `standalone: false` component, which only its declaring NgModule can provide.
   * `undefined` when the analyzer could not determine standalone status.
   */
  standalone: boolean | undefined;
  /** NgModules the story's `moduleMetadata` adds to its template scope. */
  ngModules?: { names: string[]; importStatements: string[] };
  /** Output binding names, each of which needs a handler for the template to compile. */
  outputs: string[];
  /** Args the template refers to by name, which the story supplied through `props: args`. */
  fields?: { name: string; value: string }[];
}

export interface HostComponentSnippet {
  snippet: string;
  /** Where the snippet holds the story's template; see `PrintedStoryDoc.markupRange`. */
  markupRange?: MarkupRange;
  /** Why the snippet does not compile as written; see `StoryDoc.warning`. */
  warning?: string;
}

const unescapeTemplateLiteral = (template: string): string =>
  template
    .replace(/\\\$\{/g, '${')
    .replace(/\\`/g, '`')
    .replace(/\\\\/g, '\\');

// Mirrors `formatPropInTemplate`, which reaches a non-identifier output through `this['name']`.
const memberName = (name: string): string => (isValidIdentifier(name) ? name : `['${name}']`);

const memberValue = (value: string): string => indentLines(value, '  ');

// Tells the reader what the snippet could not resolve on its own: a known non-standalone
// component, an unresolvable standalone status, or a story-file-local component that has no
// import to derive (which the snippet names without bringing into scope).
const importabilityWarning = ({
  componentName,
  componentImport,
  viaComponentOutlet,
  standalone,
  importable,
  moduleNames,
}: {
  componentName: string;
  componentImport: string | undefined;
  viaComponentOutlet: boolean;
  standalone: boolean | undefined;
  importable: boolean | undefined;
  moduleNames: string[];
}): string | undefined => {
  const addDirectly =
    componentImport === undefined
      ? `add ${componentName} to \`imports\` directly`
      : `import ${componentName} and add it to \`imports\` directly`;

  if (!viaComponentOutlet && standalone === false && moduleNames.length === 0) {
    return (
      `${componentName} is declared with \`standalone: false\`, so it cannot be listed in the ` +
      `host component's \`imports\`. Add the NgModule that declares and exports ` +
      `${componentName} to \`imports\` to make this snippet compile.`
    );
  }
  if (standalone === undefined && !viaComponentOutlet) {
    return moduleNames.length > 0
      ? `${componentName}'s \`standalone\` status could not be determined, so the NgModules ` +
          `readable from \`moduleMetadata\` were listed instead of importing ${componentName} ` +
          `directly. Confirm one of them declares and exports ${componentName}; if ` +
          `${componentName} is standalone instead, ${addDirectly}.`
      : `${componentName}'s \`standalone\` status could not be determined, so it was not added ` +
          `to the host component's \`imports\`. Add the NgModule that declares and exports ` +
          `${componentName}, or, if it is standalone, ${addDirectly}.`;
  }
  if (importable && componentImport === undefined) {
    return `${componentName} is declared in the story file, so the snippet references it without importing it.`;
  }
  return undefined;
};

// A template `buildTemplate` broke over lines moves onto its own lines inside the literal too.
const embedTemplate = (template: string): string =>
  template.includes('\n')
    ? `\n${template
        .split('\n')
        .map((line) => (line === '' ? line : `    ${line}`))
        .join('\n')}`
    : template;

export const buildHostComponentSnippet = ({
  template,
  componentName,
  componentImport,
  viaComponentOutlet,
  standalone,
  ngModules,
  outputs,
  fields = [],
}: HostComponentSnippetInput): HostComponentSnippet => {
  // A `standalone: false` component is only reachable through its declaring NgModule, which static
  // analysis cannot find reliably. The modules the story's own `moduleMetadata` lists are the next
  // best claim; without them the tag path leaves `imports` empty and warns why instead. A standalone
  // component imports itself and still needs those modules, since its template may depend on them.
  const importable = componentName !== undefined && (viaComponentOutlet || standalone);
  const moduleNames = viaComponentOutlet ? [] : (ngModules?.names ?? []);
  const imports = [
    ...(viaComponentOutlet ? ["import { NgComponentOutlet } from '@angular/common';"] : []),
    "import { Component } from '@angular/core';",
    ...(componentImport && importable ? [componentImport] : []),
    ...(moduleNames.length > 0 ? (ngModules?.importStatements ?? []) : []),
  ];

  // Under `*ngComponentOutlet` the component is referenced as a value, not matched as an element,
  // so the directive is what the host declares and the class has to be reachable from the template.
  const declared = viaComponentOutlet
    ? 'NgComponentOutlet'
    : [...(standalone && componentName ? [componentName] : []), ...moduleNames].join(', ');
  const members = [
    ...(viaComponentOutlet ? [`  protected readonly ${componentName} = ${componentName};`] : []),
    ...fields.map(({ name, value }) => `  ${memberName(name)} = ${memberValue(value)};`),
    ...outputs.map((name) => `  ${memberName(name)}(event: unknown) {}`),
  ];
  const body = members.length > 0 ? `{\n${members.join('\n')}\n}` : '{}';

  const head = [
    imports.join('\n'),
    '',
    '@Component({',
    `  selector: '${HOST_SELECTOR}',`,
    `  imports: [${declared}],`,
    '  template: `',
  ].join('\n');
  const embedded = embedTemplate(escapeTemplateLiteral(template));
  const snippet = [`${head}${embedded}\`,`, '})', `export class ${HOST_CLASS} ${body}`].join('\n');
  // From the code of the template's first line, which a template on lines of its own indents.
  const markupRange = {
    start: head.length + /^\s*/.exec(embedded)![0].length,
    end: head.length + embedded.length,
    templateLiteral: true,
  };

  const warning =
    componentName === undefined
      ? undefined
      : importabilityWarning({
          componentName,
          componentImport,
          viaComponentOutlet,
          standalone,
          importable,
          moduleNames,
        });

  return warning === undefined ? { snippet, markupRange } : { snippet, markupRange, warning };
};

const TEMPLATE_LITERAL = /^ {2}template: `([\s\S]*)`,$/m;

/**
 * Recovers the template from a snippet {@link buildHostComponentSnippet} produced.
 *
 * The comparison gates read the template, not the wrapper, so they keep measuring the same thing
 * they measured when the snippet was the template alone.
 */
export const extractHostComponentTemplate = (snippet: string): string | undefined => {
  const match = TEMPLATE_LITERAL.exec(snippet);
  return match ? unescapeTemplateLiteral(unembedTemplate(match[1])) : undefined;
};

// Inverse of `embedTemplate`, so extraction returns what `buildTemplate` produced.
const unembedTemplate = (template: string): string =>
  template.startsWith('\n')
    ? template
        .slice(1)
        .split('\n')
        .map((line) => line.replace(/^ {4}/, ''))
        .join('\n')
    : template;
