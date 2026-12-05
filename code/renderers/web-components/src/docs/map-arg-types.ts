import type { SBType, StrictArgTypes, StrictInputType } from 'storybook/internal/types';

import type {
  CustomElementsItem,
  CustomElementsItemGroups,
} from './custom-elements-manifest-types.ts';
import { eventActionName } from '../docgen/component-docgen/arg-types/event-action-name.ts';

type TableDefaultSummary = NonNullable<
  NonNullable<StrictInputType['table']>['defaultValue']
>['summary'];

// The legacy runtime keeps manifest type text as the sbType name; server docgen maps real SBTypes.
type MappedTypeFields = Pick<StrictInputType, 'control'> & {
  type: SBType | { name: string | undefined };
};

const ITEM_GROUPS: [keyof CustomElementsItemGroups, string][] = [
  ['members', 'properties'],
  ['properties', 'properties'],
  ['attributes', 'attributes'],
  ['events', 'events'],
  ['slots', 'slots'],
  ['cssProperties', 'css custom properties'],
  ['cssParts', 'css shadow parts'],
];

export function mapArgTypes(groups: CustomElementsItemGroups): StrictArgTypes {
  return ITEM_GROUPS.reduce<StrictArgTypes>(
    (argTypes, [groupName, category]) => ({
      ...argTypes,
      ...mapData(groups[groupName] ?? [], category),
    }),
    {}
  );
}

function mapItem(item: CustomElementsItem, category: string): StrictInputType {
  const text = typeText(item, category);

  return {
    name: item.name,
    required: false,
    description: item.description,
    ...(inputType(category, text) as Pick<StrictInputType, 'type' | 'control'>),
    table: {
      category,
      type: { summary: text },
      defaultValue: {
        summary: (item.default !== undefined
          ? item.default
          : item.defaultValue) as TableDefaultSummary,
      },
    },
  };
}

function inputType(category: string, text: string | undefined): MappedTypeFields {
  switch (category) {
    case 'attributes':
    case 'properties':
      return { type: { name: text } };
    case 'slots':
      return { type: { name: 'string' } };
    case 'css custom properties':
      return cssCustomPropertyControl(text);
    default:
      return { type: { name: 'void' } };
  }
}

// Mirrors cssCustomPropertyControl in src/docgen/component-docgen/arg-types/map-arg-types.ts. This
// copy guards the type because typeText can pass through a non-string `type.text` from a manifest.
function cssCustomPropertyControl(syntax: string | undefined): MappedTypeFields {
  const lowerSyntax = typeof syntax === 'string' ? syntax.toLowerCase() : undefined;

  if (lowerSyntax === '<color>') {
    return { type: { name: 'string' }, control: { type: 'color' } };
  }
  if (lowerSyntax === '<number>' || lowerSyntax === '<integer>') {
    return { type: { name: 'number' } };
  }
  return { type: { name: 'string' } };
}

function mapEvent(item: CustomElementsItem): StrictInputType[] {
  const name = eventActionName(item.name);

  return [{ name, action: { name: item.name }, table: { disable: true } }, mapItem(item, 'events')];
}

function mapData(items: CustomElementsItem[], category: string): StrictArgTypes {
  return items
    .filter((item) => item?.name)
    .reduce<StrictArgTypes>((acc, item) => {
      if (item.kind === 'method') {
        return acc;
      }

      switch (category) {
        case 'events':
          mapEvent(item).forEach((argType) => {
            acc[argType.name] = argType;
          });
          break;
        default:
          acc[item.name] = mapItem(item, category);
          break;
      }

      return acc;
    }, {});
}

function typeText(item: CustomElementsItem, category: string): string | undefined {
  // Only a CSS custom property carries `syntax`, its expected value syntax; some analyzers write `type` instead.
  const syntax = category === 'css custom properties' ? item.syntax : undefined;
  return (
    (typeof syntax === 'string' ? syntax : undefined) ??
    (typeof item.type === 'string' ? item.type : item.type?.text)
  );
}
