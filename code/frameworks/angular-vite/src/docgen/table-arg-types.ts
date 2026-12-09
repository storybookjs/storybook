import type { ArgTypes } from 'storybook/internal/types';

// What a template can set on a component, for its props table and for the controls of its element
// in a story's code. An output is a handler, which a control cannot write. An attribute that its
// selector names, as `sbAction` of `button[sbAction]`, calls the component and gives it nothing,
// and what stands between the tags of a component whose template has no `<ng-content>` is not
// drawn: neither has a row.
export const tableArgTypes = <Rows extends ArgTypes>(
  argTypes: Rows,
  { selector, projectsContent }: { selector?: string; projectsContent?: boolean }
): Rows => {
  const attributes = [...(selector ?? '').matchAll(/\[([-.\w*\\$]+)[^\]]*\]/g)].map(([, name]) =>
    name.replaceAll('\\', '')
  );
  const rowless = [...attributes, ...(projectsContent === false ? ['children'] : [])].filter(
    (name) => !Object.hasOwn(argTypes, name)
  );
  return {
    ...Object.fromEntries(
      Object.entries(argTypes).map(([name, argType]) => [
        name,
        argType.table?.category === 'outputs'
          ? { ...argType, type: { name: 'function' as const } }
          : argType,
      ])
    ),
    ...Object.fromEntries(rowless.map((name) => [name, { name, table: { disable: true } }])),
  } as Rows;
};
