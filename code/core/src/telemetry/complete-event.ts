import { getAnonymousProjectId } from './anonymous-id.ts';
import { sanitizeError } from './sanitize.ts';
import { collectStorybookMetadata } from './storybook-metadata.ts';
import type { EventCompletion, TelemetryEvent } from './types.ts';

/** Adds what a command leaves to the sender: the metadata, and the anonymous id of the project. */
export async function completeEvent(
  event: TelemetryEvent,
  { metadataInput, enableCrashReports }: EventCompletion
) {
  if (metadataInput) {
    try {
      event.metadata = await collectStorybookMetadata(metadataInput);
    } catch (error) {
      event.payload.metadataErrorMessage = sanitizeError(error as Error).message;

      if (enableCrashReports) {
        event.payload.metadataError = sanitizeError(error as Error);
      }
    }
  }

  event.context = { ...event.context, anonymousId: getAnonymousProjectId() };
}
