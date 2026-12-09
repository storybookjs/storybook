import { getCodeDialect } from './dialect.ts';
import type { CodeElement } from './types.ts';

/**
 * The name, of `names`, of the component `element` draws, as `dialect` finds it: by `draws`, or
 * else by the names its tag finds a component by, in their order.
 */
export function componentOf(
  element: CodeElement,
  names: readonly string[],
  dialect = getCodeDialect()
): string | undefined {
  const draws = dialect?.draws;
  if (draws) {
    return names.find((name) => draws(element, name));
  }
  return (dialect?.names?.(element.name) ?? [element.name]).find((name) => names.includes(name));
}
