import type { HoleRef, SnippetTemplate } from 'storybook/internal/docs-tools/snippets';

// The places a story-docs snippet prints an arg in, which the story-docs build writes holes for and
// `printHole` prints a changed arg for: in the Lit template of a story without a render, or in the
// code of a story's render function. An attribute `name` or custom `property` is left out where it
// is the arg's own name.
export type HtmlHolePlace =
  // An attribute, or nothing. `render`: the attribute Storybook's render sets; `field`: as that,
  // but `name=""` while empty, and `trueDefault` a field that defaults to `true`, which `false`
  // sets as a property.
  | { kind: 'attr'; name?: string; mode: 'render' | 'field'; trueDefault?: true }
  // The value as code, in a render function.
  | { kind: 'code' }
  // A declaration in the `style` attribute, and `cssattr` a spread hole for the `style` attribute
  // while the snippet prints none: each property, and the arg that sets it.
  | { kind: 'css'; property?: string }
  | { kind: 'cssattr'; properties: { arg: string; property: string }[] }
  | { kind: 'slot'; name: string }
  // A part or state rule in the `<style>`, and `style` the `<style>` of it alone, with the line
  // break after it.
  | { kind: 'rule'; selector: string }
  | { kind: 'style'; selector: string }
  // A `.name=${…}` property binding, or nothing.
  | { kind: 'prop'; name?: string }
  // An arg the template reads where the snippet cannot follow it.
  | { kind: 'guard' };

export type HtmlHole = HoleRef<HtmlHolePlace>;

// An `attr` hole for the attribute `name`, which it leaves out where that is the arg it reads.
export const attrHole = (
  arg: string,
  name: string,
  mode: Extract<HtmlHolePlace, { kind: 'attr' }>['mode'],
  trueDefault?: boolean
): HtmlHole => ({
  kind: 'attr',
  arg,
  ...(name !== arg && { name }),
  mode,
  ...(trueDefault && { trueDefault: true }),
});

export type HtmlSnippetTemplate = SnippetTemplate<HtmlHolePlace>;
