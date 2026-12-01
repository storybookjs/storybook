import { logger } from 'storybook/internal/node-logger';

import type ts from 'typescript';
import type { ComponentMeta, ComponentMetaChecker } from 'vue-component-meta';

import { fillEvents } from './fill-meta-events.ts';
import { fillTemplateSlots } from './fill-template-slots.ts';

/**
 * Fill in what Volar leaves out of the extracted meta: event descriptions and tags, runtime-declared
 * emits it drops or leaks as `onX` props, and template slots with their `@slot` comments.
 */
export function fillVolarMetaGaps(
  typescript: typeof ts,
  checker: ComponentMetaChecker,
  filename: string,
  source: string | undefined,
  entries: { name: string; meta: ComponentMeta }[]
): void {
  // Both passes only enrich what Volar extracted, so a failure must not cost the file its docgen.
  try {
    fillEvents(typescript, checker, filename, entries);
  } catch (error) {
    logger.debug(`Vue docgen could not read the events of ${filename}: ${String(error)}`);
  }
  try {
    fillTemplateSlots(filename, source, entries);
  } catch (error) {
    logger.debug(`Vue docgen could not read the template slots of ${filename}: ${String(error)}`);
  }
}
