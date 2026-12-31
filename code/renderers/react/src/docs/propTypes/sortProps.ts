import type { PropDef } from 'storybook/internal/docs-tools';

type Component = any;

// @deprecated Remove in Storybook 12. Builder docgen needs component.propTypes to restore
// the original prop order when react-docgen reorders props.
export function keepOriginalDefinitionOrder(
  extractedProps: PropDef[],
  component: Component
): PropDef[] {
  const { propTypes } = component;

  if (propTypes != null) {
    return Object.keys(propTypes)
      .map((x) => extractedProps.find((y) => y.name === x))
      .filter(Boolean) as PropDef[];
  }

  return extractedProps;
}
