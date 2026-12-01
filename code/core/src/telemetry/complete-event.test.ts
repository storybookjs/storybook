import { beforeEach, expect, it, vi } from 'vitest';

import { getAnonymousProjectId } from './anonymous-id.ts';
import { completeEvent } from './complete-event.ts';
import { type MetadataInput, collectStorybookMetadata } from './storybook-metadata.ts';
import type { TelemetryEvent } from './types.ts';

vi.mock('./anonymous-id.ts', { spy: true });
vi.mock('./storybook-metadata.ts', { spy: true });

const metadataInput = { packageJsonPath: '/project/package.json' } as MetadataInput;

const event = (): TelemetryEvent => ({
  eventType: 'dev',
  eventId: 'event-id',
  sessionId: 'session-id',
  payload: {},
  context: { storybookVersion: '11.0.0' },
});

beforeEach(() => {
  vi.mocked(getAnonymousProjectId).mockReturnValue('project-id');
  vi.mocked(collectStorybookMetadata).mockResolvedValue({ storybookVersion: '11.0.0' } as any);
});

it('adds the metadata collected from the input, and the anonymous project id', async () => {
  const completed = event();

  await completeEvent(completed, { cwd: '/project', metadataInput });

  expect(collectStorybookMetadata).toHaveBeenCalledWith(metadataInput);
  expect(completed).toEqual({
    ...event(),
    metadata: { storybookVersion: '11.0.0' },
    context: { storybookVersion: '11.0.0', anonymousId: 'project-id' },
  });
});

it('reports metadata it cannot collect in the payload, with the error itself for crash reports', async () => {
  vi.mocked(collectStorybookMetadata).mockRejectedValue(new Error('no preview'));
  const withoutCrashReports = event();
  const withCrashReports = event();

  await completeEvent(withoutCrashReports, { cwd: '/project', metadataInput });
  await completeEvent(withCrashReports, {
    cwd: '/project',
    metadataInput,
    enableCrashReports: true,
  });

  expect(withoutCrashReports.payload).toEqual({ metadataErrorMessage: 'no preview' });
  expect(withCrashReports.payload).toEqual({
    metadataErrorMessage: 'no preview',
    metadataError: expect.objectContaining({ message: 'no preview' }),
  });
  expect(withCrashReports.context.anonymousId).toBe('project-id');
});

it('only adds the anonymous project id when the command could not read the input', async () => {
  const completed = event();

  await completeEvent(completed, { cwd: '/project' });

  expect(collectStorybookMetadata).not.toHaveBeenCalled();
  expect(completed.metadata).toBeUndefined();
  expect(completed.context.anonymousId).toBe('project-id');
});
