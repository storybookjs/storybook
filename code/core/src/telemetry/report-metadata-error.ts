import { sanitizeError } from './sanitize.ts';

// How an event reports metadata that could not be collected, wherever that happens.
export function reportMetadataError(
  payload: Record<string, unknown>,
  error: unknown,
  enableCrashReports?: boolean
) {
  payload.metadataErrorMessage = sanitizeError(error as Error).message;

  if (enableCrashReports) {
    payload.metadataError = sanitizeError(error as Error);
  }
}
