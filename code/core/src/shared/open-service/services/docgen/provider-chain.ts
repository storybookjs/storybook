import { pathToFileURL } from 'node:url';

import type {
  DocgenMiddleware,
  DocgenProvider,
  DocgenProviderDescriptor,
  DocgenWorkerModule,
} from './types.ts';

/** Identity provider that seeds the chain; the bottom of the stack has no docgen to contribute. */
const seedProvider: DocgenProvider = async () => undefined;

/**
 * Imports each descriptor's module and folds its middleware over the chain, in descriptor order, so
 * a later registrant wraps (and can delegate to) the earlier ones.
 */
export async function composeDocgenProvider(
  descriptors: DocgenProviderDescriptor[]
): Promise<DocgenProvider> {
  let provider = seedProvider;
  for (const descriptor of descriptors) {
    const moduleUrl = pathToFileURL(descriptor.moduleSpecifier).href;
    const mod = (await import(moduleUrl)) as Partial<DocgenWorkerModule>;
    if (typeof mod.createDocgenProvider !== 'function') {
      throw new Error(
        `docgen worker module "${descriptor.moduleSpecifier}" does not export createDocgenProvider`
      );
    }
    const middleware: DocgenMiddleware = await mod.createDocgenProvider(descriptor.options);
    provider = middleware(provider);
  }
  return provider;
}

/**
 * Runs the chain on the calling thread, for a process that awaits its docgen and has no server to
 * keep responsive. The worker would load Storybook, the renderers and TypeScript a second time, in
 * an isolate without the compile cache. The chain is composed on the first extract.
 */
export function createMainThreadDocgenProvider(
  descriptors: DocgenProviderDescriptor[]
): DocgenProvider {
  let chain: Promise<DocgenProvider> | undefined;
  return async (input) => (await (chain ??= composeDocgenProvider(descriptors)))(input);
}
