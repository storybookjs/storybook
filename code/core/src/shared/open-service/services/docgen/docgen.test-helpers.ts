import { forEachInput } from '../../../../common/utils/provider-list.ts';
import { type RegisterDocgenServiceOptions, registerDocgenService } from './server.ts';
import type { DocgenPayload, DocgenProviderInput } from './types.ts';

/** A docgen provider as most tests write one: it extracts one component per call. */
export type DocgenProviderForOneInput = (
  input: DocgenProviderInput
) => Promise<DocgenPayload | undefined>;

/** `registerDocgenService` for a provider that extracts one component per call. */
export const registerDocgenServiceForEachInput = ({
  docgenProvider,
  ...options
}: Omit<RegisterDocgenServiceOptions, 'docgenProvider'> & {
  docgenProvider: DocgenProviderForOneInput;
}) => registerDocgenService({ ...options, docgenProvider: forEachInput(docgenProvider) });
