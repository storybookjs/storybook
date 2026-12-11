import type { HoleMarks, HoleRef, SnippetTemplate } from 'storybook/internal/docs-tools/snippets';

// The places a story-docs snippet prints an arg in, which the story-docs build writes holes for and
// `printHole` prints a changed arg for: in the snippet of a story without a render, or in the code
// of a story's render function. An attribute `name` or custom `property` is left out where it is
// the arg's own name. Each hole of an html snippet has `language: 'html'`; any other one is Lit.
export type HtmlHolePlace =
  | ((MarkupPlace | LitPlace) & { language?: never })
  | ((MarkupPlace | ScriptPlace) & { language: 'html' });

export type HtmlHole = HoleRef<HtmlHolePlace>;

export type HtmlSnippetTemplate = SnippetTemplate<HtmlHolePlace>;

// A line of the `<script>` after an html snippet that sets the property `name`: to `code`, as the
// story sets it, or to the arg `arg` once a control changes it.
export interface ScriptProperty {
  name: string;
  arg?: string;
  code?: string;
  // An attribute's arg, whose line prints only for a value its attribute cannot hold.
  attribute?: 'object' | 'object-or-false';
}

// A listener statement of the `<script>` after an html snippet.
export interface ScriptListener {
  event: string;
  handler: string;
}

type MarkupPlace =
  // An attribute, or nothing.
  | {
      kind: 'attr';
      name?: string;
      // `render`: the attribute Storybook's render sets; `field`: as that, but `name=""` while empty.
      mode: 'render' | 'field';
      // A field that defaults to `true`, which `false` sets as a property.
      trueDefault?: true;
      // An `-attr` key, which never sets a property.
      attrOnly?: true;
    }
  // A declaration in the `style` attribute, and `cssattr` a spread hole for the `style` attribute
  // while the snippet prints none: each property, and the arg that sets it.
  | { kind: 'css'; property?: string }
  | { kind: 'cssattr'; properties: { arg: string; property: string }[] }
  | { kind: 'slot'; name: string }
  // A part or state rule in the `<style>`, and `style` the `<style>` of it alone, with the line
  // break after it.
  | { kind: 'rule'; selector: string }
  | { kind: 'style'; selector: string }
  // An arg the template reads where the snippet cannot follow it.
  | { kind: 'guard' };

type LitPlace =
  // The value as code, in a render function.
  | { kind: 'code' }
  // A `.name=${…}` property binding, or nothing.
  | { kind: 'prop'; name?: string };

// The `<script>` after an html snippet, or nothing while it has no statement.
type ScriptPlace = { kind: 'script'; properties: ScriptProperty[]; listeners: ScriptListener[] };

// An `attr` hole for the attribute `name`, which it leaves out where that is the arg it reads.
export const attrHole = (
  arg: string,
  name: string,
  mode: Extract<HtmlHolePlace, { kind: 'attr' }>['mode'],
  trueDefault?: boolean,
  attrOnly?: boolean
): HtmlHole => ({
  kind: 'attr',
  arg,
  ...(name !== arg && { name }),
  mode,
  ...(trueDefault && { trueDefault: true }),
  ...(attrOnly && { attrOnly: true }),
});

// Marks that write each hole of an html snippet with `language: 'html'`.
export const htmlHoleMarks = (marks: HoleMarks<HtmlHolePlace>): HoleMarks<HtmlHolePlace> => ({
  ...marks,
  mark: (ref, text, space) => marks.mark({ ...ref, language: 'html' } as HtmlHole, text, space),
});
