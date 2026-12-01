import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';

import { parse } from 'pathe';

import { getAnonymousProjectId } from './anonymous-id.ts';
import { set as saveToCache } from './event-cache.ts';
import { getSessionId } from './session-id.ts';
import { sendTelemetry } from './telemetry.ts';

vi.mock('./anonymous-id.ts', { spy: true });
vi.mock('./event-cache.ts', { spy: true });
vi.mock('./session-id.ts', { spy: true });
vi.mock('node:child_process', { spy: true });

const createSender = () =>
  Object.assign(new EventEmitter(), {
    connected: true,
    send: vi.fn((_event: unknown, written: () => void) => written()),
    unref: vi.fn(),
    kill: vi.fn(),
    channel: { unref: vi.fn() } as { unref: () => void } | undefined,
  });

let sender: ReturnType<typeof createSender>;

beforeEach(() => {
  sender = createSender();
  vi.mocked(getAnonymousProjectId).mockReturnValue('project-id');
  vi.mocked(saveToCache).mockImplementation(async () => {});
  vi.mocked(getSessionId).mockImplementation(() => 'session-id');
  vi.mocked(spawn).mockImplementation(() => sender as any);
});

afterEach(() => {
  sender.connected = false;
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const sentMessages = () => sender.send.mock.calls.map(([message]) => message);
const sentEvents = () => sentMessages().map((message: any) => message.event);

it('sends every event to one detached process, with its data and context', async () => {
  await sendTelemetry({ eventType: 'dev', payload: { foo: 'bar' } });
  await sendTelemetry({ eventType: 'build', payload: {} });

  expect(sentEvents()).toEqual([
    expect.objectContaining({
      eventType: 'dev',
      payload: { foo: 'bar' },
      sessionId: 'session-id',
      eventId: expect.any(String),
      context: expect.objectContaining({ storybookVersion: expect.any(String) }),
    }),
    expect.objectContaining({ eventType: 'build' }),
  ]);

  expect(spawn).toHaveBeenCalledTimes(1);
  const [command, args, options] = vi.mocked(spawn).mock.calls[0];
  expect(command).toBe(process.execPath);
  expect(args).toEqual([expect.stringMatching(/sender/)]);
  expect(options).toMatchObject({
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    windowsHide: true,
  });
});

it('starts sending an event before its first await', () => {
  void sendTelemetry({ eventType: 'dev', payload: {} });

  expect(sentEvents()).toEqual([expect.objectContaining({ eventType: 'dev' })]);
});

it('resolves only when the event is written to the process', async () => {
  let written = () => {};
  sender.send.mockImplementationOnce((_event, callback) => {
    written = callback;
  });
  let resolved = false;
  const sent = sendTelemetry({ eventType: 'dev', payload: {} }).then(() => {
    resolved = true;
  });

  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(resolved).toBe(false);

  written();
  await sent;
  expect(resolved).toBe(true);
});

it('still waits for the event to be written when the local event cache cannot be saved', async () => {
  vi.mocked(saveToCache).mockRejectedValue(new Error('EACCES'));
  let written = () => {};
  sender.send.mockImplementationOnce((_event, callback) => {
    written = callback;
  });
  let resolved = false;
  const sent = sendTelemetry({ eventType: 'dev', payload: {} }).then(() => {
    resolved = true;
  });

  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(resolved).toBe(false);

  written();
  await sent;
  expect(resolved).toBe(true);
});

it('stops waiting, and stops the process, when it does not take the event within two seconds', async () => {
  vi.useFakeTimers();
  sender.send.mockImplementationOnce(() => {});
  let resolved = false;
  const sent = sendTelemetry({ eventType: 'dev', payload: {} }).then(() => {
    resolved = true;
  });

  await vi.advanceTimersByTimeAsync(1999);
  expect(resolved).toBe(false);
  expect(sender.kill).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  await sent;
  expect(resolved).toBe(true);
  expect(sender.kill).toHaveBeenCalled();
});

it('leaves no timer behind, whether the event is written or cannot be sent', async () => {
  vi.useFakeTimers();

  await sendTelemetry({ eventType: 'dev', payload: {} });
  sender.send.mockImplementationOnce(() => {
    throw new TypeError('Converting circular structure to JSON');
  });
  await sendTelemetry({ eventType: 'build', payload: {} });

  expect(vi.getTimerCount()).toBe(0);
});

it('saves the event it sends to the local event cache', async () => {
  await sendTelemetry({ eventType: 'dev', payload: {} });

  expect(saveToCache).toHaveBeenCalledWith('dev', sentEvents()[0]);
});

it('leaves the anonymous project id to the process, when it is to complete the event', async () => {
  const completion = { cwd: '/project' };

  await sendTelemetry({ eventType: 'dev', payload: {} }, {}, completion);

  expect(sentMessages()).toEqual([
    { event: expect.objectContaining({ context: expect.anything() }), completion },
  ]);
  expect(sentEvents()[0].context).not.toHaveProperty('anonymousId');
  expect(getAnonymousProjectId).not.toHaveBeenCalled();
});

it('adds the anonymous project id here, when the process is not to complete the event', async () => {
  await sendTelemetry({ eventType: 'dev', payload: {} });

  expect(sentEvents()[0].context).toHaveProperty('anonymousId', 'project-id');
});

it('lets neither the process nor its channel keep this process alive', async () => {
  await sendTelemetry({ eventType: 'dev', payload: {} });

  expect(sender.unref).toHaveBeenCalled();
  expect(sender.channel?.unref).toHaveBeenCalled();
});

it('starts the process on a runtime whose channel cannot be unreferenced', async () => {
  sender.channel = undefined;

  await sendTelemetry({ eventType: 'dev', payload: {} });

  expect(sentEvents()).toHaveLength(1);
});

it('starts a new process when the last one is gone', async () => {
  await sendTelemetry({ eventType: 'dev', payload: {} });
  sender.connected = false;
  const next = createSender();
  sender = next;

  await sendTelemetry({ eventType: 'build', payload: {} });

  expect(spawn).toHaveBeenCalledTimes(2);
  expect(next.send).toHaveBeenCalledWith(
    { event: expect.objectContaining({ eventType: 'build' }) },
    expect.any(Function)
  );
});

it.each([
  {
    platform: 'win32',
    cwd: parse(process.execPath).root,
    where: 'at the root of the drive on Windows, so the project stays deletable',
  },
  { platform: 'linux', cwd: undefined, where: 'where this process is, elsewhere' },
])('starts the process $where', async ({ platform, cwd }) => {
  const actual = process.platform;
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  try {
    await sendTelemetry({ eventType: 'dev', payload: {} });
  } finally {
    Object.defineProperty(process, 'platform', { value: actual, configurable: true });
  }

  const [, , options] = vi.mocked(spawn).mock.calls[0];
  expect(options?.cwd).toBe(cwd);
});

it('starts the process without the options that would make it wait for a debugger or never exit', async () => {
  vi.stubEnv(
    'NODE_OPTIONS',
    [
      '--inspect-brk=0',
      '"--inspect-brk=0"',
      '--inspect_wait',
      '--watch',
      '--require /my--inspect-app/.pnp.cjs',
      '--require "/my dir/--inspect app/preload.cjs"',
      '--inspect-port 9229',
      '--use-openssl-ca',
      '--inspect',
    ].join(' ')
  );
  vi.stubEnv('BUN_OPTIONS', "'--inspect-wait=0' --hot --smol --watch");

  await sendTelemetry({ eventType: 'dev', payload: {} });

  const [, , options] = vi.mocked(spawn).mock.calls[0];
  expect(options.env?.NODE_OPTIONS?.split(' ').filter(Boolean).join(' ')).toBe(
    '--require /my--inspect-app/.pnp.cjs --require "/my dir/--inspect app/preload.cjs" --inspect-port 9229 --use-openssl-ca'
  );
  expect(options.env?.BUN_OPTIONS?.trim()).toBe('--smol');
});

it('still resolves when the process cannot be started', async () => {
  vi.mocked(spawn).mockImplementationOnce(() => {
    throw new Error('spawn EPERM');
  });

  await expect(sendTelemetry({ eventType: 'dev', payload: {} })).resolves.toBeUndefined();
  expect(saveToCache).toHaveBeenCalledWith('dev', expect.objectContaining({ eventType: 'dev' }));
});

it('does not crash when the process fails after it was started, and starts a new one', async () => {
  await sendTelemetry({ eventType: 'dev', payload: {} });

  expect(() => sender.emit('error', new Error('spawn ENOENT'))).not.toThrow();

  // Node keeps calling a process that could not be started connected.
  expect(sender.connected).toBe(true);
  await sendTelemetry({ eventType: 'build', payload: {} });
  expect(spawn).toHaveBeenCalledTimes(2);
});

it('still resolves when building the event throws', async () => {
  vi.mocked(getSessionId).mockImplementationOnce(() => {
    throw new Error('disk');
  });

  await expect(sendTelemetry({ eventType: 'dev', payload: {} })).resolves.toBeUndefined();
  expect(spawn).not.toHaveBeenCalled();
});
