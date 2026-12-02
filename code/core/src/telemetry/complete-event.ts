import { getAnonymousProjectId } from './anonymous-id.ts';
import { reportMetadataError } from './report-metadata-error.ts';
import { type MetadataInput, collectStorybookMetadata } from './storybook-metadata.ts';
import type { TelemetryEvent } from './types.ts';

// What a command hands the sender. Not exported from the package: only this package's own command
// and sender speak it.
export interface SenderMessage {
  event: TelemetryEvent;
  // Present when the sender is to add the metadata and the anonymous project id
  completion?: EventCompletion;
}

export interface EventCompletion {
  // The command's working directory, which the lookups resolve against
  cwd: string;
  // Absent when the command could not read it, which the event's payload then reports
  metadataInput?: MetadataInput;
  enableCrashReports?: boolean;
}

export async function completeEvent(
  event: TelemetryEvent,
  { metadataInput, enableCrashReports }: EventCompletion
) {
  if (metadataInput) {
    try {
      event.metadata = await collectStorybookMetadata(metadataInput);
    } catch (error) {
      reportMetadataError(event.payload, error, enableCrashReports);
    }
  }

  event.context = { ...event.context, anonymousId: getAnonymousProjectId() };
}
