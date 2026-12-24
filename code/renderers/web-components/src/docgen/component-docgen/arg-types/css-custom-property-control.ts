import type { StrictInputType } from 'storybook/internal/types';

type CssCustomPropertyControlFields = Pick<StrictInputType, 'type' | 'control'> & {
  control?: { type: 'color' };
};

export function cssCustomPropertyControl(
  syntax: string | undefined
): CssCustomPropertyControlFields {
  const lowerSyntax = syntax?.toLowerCase();

  if (lowerSyntax === '<color>') {
    return { type: { name: 'string' }, control: { type: 'color' } };
  }
  if (lowerSyntax === '<number>' || lowerSyntax === '<integer>') {
    return { type: { name: 'number' } };
  }
  return { type: { name: 'string' } };
}
