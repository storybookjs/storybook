import type { ArgTypes } from 'storybook/internal/types';

import { CssSelector } from '@angular/compiler';

// What a template can set on a component, for its props table and for the controls of its element
// in a story's code. An output or a method is a function, which no control writes. An attribute
// that its selector names, as `sbAction` of `button[sbAction]`, only makes the selector match and
// sets no input, and what stands between the tags of a component whose template has no
// `<ng-content>` is not drawn: neither has a row.
export const tableArgTypes = <Rows extends ArgTypes>(
  argTypes: Rows,
  { selector, projectsContent }: { selector?: string; projectsContent?: boolean }
): Rows => {
  // An attribute under `:not(...)` is one the element must not have.
  const attributes = CssSelector.parse(selector ?? '').flatMap(({ attrs }) =>
    attrs.filter((_, index) => index % 2 === 0)
  );
  const rowless = [...attributes, ...(projectsContent === false ? ['children'] : [])].filter(
    (name) => !Object.hasOwn(argTypes, name)
  );
  return {
    ...Object.fromEntries(
      Object.entries(argTypes).map(([name, argType]) => [
        name,
        ['outputs', 'methods'].includes(argType.table?.category ?? '')
          ? { ...argType, type: { name: 'function' as const } }
          : argType,
      ])
    ),
    ...Object.fromEntries(rowless.map((name) => [name, { name, table: { disable: true } }])),
  } as Rows;
};
