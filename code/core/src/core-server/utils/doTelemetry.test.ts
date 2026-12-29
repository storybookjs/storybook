import { afterEach, expect, it, vi } from 'vitest';
import { telemetry } from 'storybook/internal/telemetry';
import type { Options } from 'storybook/internal/types';
import { markFederationWorkspace } from '../federation/telemetry.ts';
import { doTelemetry } from './doTelemetry.ts';

vi.mock('storybook/internal/telemetry', () => ({
  telemetry: vi.fn(),
  getPrecedingUpgrade: vi.fn(),
}));
vi.mock('./observe-project.ts', () => ({ getProjectObservation: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it.each([
  { workspace: true, previewOnly: false, spawned: false, role: 'workspace' },
  { workspace: false, previewOnly: true, spawned: true, role: 'preview' },
  { workspace: false, previewOnly: true, spawned: false, role: undefined },
  { workspace: false, previewOnly: false, spawned: false, role: undefined },
  { workspace: false, previewOnly: false, spawned: true, role: undefined },
])(
  'tags only active federation servers on dev events ($workspace, $previewOnly, $spawned)',
  async ({ workspace, previewOnly, spawned, role }) => {
    vi.stubEnv('SB_INTERNAL_FEDERATION_PREVIEW', spawned ? '1' : undefined);
    const app = {} as Parameters<typeof doTelemetry>[0];
    if (workspace) markFederationWorkspace(app);
    await doTelemetry(
      app,
      {},
      Promise.resolve({ getIndexAndStats: async () => undefined } as unknown as Awaited<
        Parameters<typeof doTelemetry>[2]
      >),
      { previewOnly, features: { experimental_federation: true } } as Options
    );
    expect(telemetry).toHaveBeenCalledTimes(1);
    const [event, makePayload] = vi.mocked(telemetry).mock.calls[0];
    expect(event).toBe('dev');
    if (typeof makePayload !== 'function')
      throw new TypeError('Expected a telemetry payload factory');
    const payload = await makePayload();
    if (role) expect(payload).toHaveProperty('federationRole', role);
    else expect(payload).not.toHaveProperty('federationRole');
  }
);
