import type { StrictArgTypes, StrictInputType } from 'storybook/internal/types';

import type {
  CustomElementsItem,
  CustomElementsItemGroups,
} from './custom-elements-manifest-types.ts';
import { cssCustomPropertyControl } from '../docgen/component-docgen/arg-types/css-custom-property-control.ts';
import { eventActionName } from '../docgen/component-docgen/arg-types/event-action-name.ts';

type TableDefaultSummary = NonNullable<
  NonNullable<StrictInputType['table']>['defaultValue']
>['summary'];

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
  const text = category === 'css custom properties' ? cssPropertyTypeText(item) : typeText(item);

  return {
    name: item.name,
    required: false,
    description: item.description,
    ...typeAndControl(category, text),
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

function typeAndControl(
  category: string,
  text: string | undefined
): Pick<StrictInputType, 'type' | 'control'> {
  switch (category) {
    case 'attributes':
    case 'properties':
      // The legacy runtime keeps manifest type text as the sbType name; server docgen maps real SBTypes.
      return { type: { name: text } as StrictInputType['type'] };
    case 'slots':
      return { type: { name: 'string' } };
    case 'css custom properties':
      return cssCustomPropertyControl(text);
    default:
      // The legacy runtime uses `void` for events and CSS parts, outside the SBType union.
      return { type: { name: 'void' } as unknown as StrictInputType['type'] };
  }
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

function typeText(item: CustomElementsItem): string | undefined {
  if (typeof item.type === 'string') {
    return item.type;
  }
  return typeof item.type?.text === 'string' ? item.type.text : undefined;
}

function cssPropertyTypeText(item: CustomElementsItem): string | undefined {
  return (typeof item.syntax === 'string' ? item.syntax : undefined) ?? typeText(item);
}
