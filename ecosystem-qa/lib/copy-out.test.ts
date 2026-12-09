import { lstatSync, rmSync, unlinkSync } from 'node:fs';

import type { SandboxProvider } from '@ai-hero/sandcastle';
import { fs as memfs, vol } from 'memfs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RefusedCopy, regularFilesOut } from './copy-out.ts';

vi.mock('node:fs', { spy: true });

beforeEach(() => {
  vol.reset();
  vi.mocked(lstatSync).mockImplementation(memfs.lstatSync as typeof lstatSync);
  vi.mocked(rmSync).mockImplementation(memfs.rmSync as typeof rmSync);
  vi.mocked(unlinkSync).mockImplementation(memfs.unlinkSync as typeof unlinkSync);
});

const SESSION = '/home/agent/.claude/projects/-home-agent-workspace/abc.jsonl';

// Stands in for `docker cp`: what the sandbox holds at a path decides what the host gets.
const providerHanding = (handOver: (hostPath: string) => void) =>
  ({
    tag: 'bind-mount',
    name: 'stand-in',
    env: {},
    sandboxHomedir: '/home/agent',
    create: async () => ({
      worktreePath: '/home/agent/workspace',
      exec: async () => ({ exitCode: 0, stdout: '', stderr: '' }),
      copyFileIn: async () => {},
      copyFileOut: async (_sandboxPath: string, hostPath: string) => handOver(hostPath),
      close: async () => {},
    }),
  }) as unknown as SandboxProvider;

const handleOf = async (provider: SandboxProvider) =>
  (provider as unknown as { create: (options: object) => Promise<HandleOut> }).create({});

interface HandleOut {
  copyFileOut: (sandboxPath: string, hostPath: string) => Promise<void>;
}

describe('regularFilesOut', () => {
  it('hands over a regular file that the sandbox copied out', async () => {
    const refused = vi.fn();
    const handle = await handleOf(
      regularFilesOut(
        providerHanding((hostPath) => memfs.writeFileSync(hostPath, '{"real":"session"}\n')),
        refused
      )
    );
    memfs.mkdirSync('/host', { recursive: true });

    await handle.copyFileOut(SESSION, '/host/abc.jsonl');

    expect(memfs.readFileSync('/host/abc.jsonl', 'utf8')).toBe('{"real":"session"}\n');
    expect(refused).not.toHaveBeenCalled();
  });

  it('deletes and refuses a symlink, naming the path in the sandbox', async () => {
    vol.fromJSON({ '/host/environ': 'PROVIDER_KEY=made-up' });
    const refused = vi.fn();
    const handle = await handleOf(
      regularFilesOut(
        providerHanding((hostPath) => memfs.symlinkSync('/host/environ', hostPath)),
        refused
      )
    );

    await expect(handle.copyFileOut(SESSION, '/host/abc.jsonl')).rejects.toThrow(
      `The sandbox handed over ${SESSION} as something other than a regular file`
    );

    expect(memfs.existsSync('/host/abc.jsonl')).toBe(false);
    expect(memfs.readFileSync('/host/environ', 'utf8')).toBe('PROVIDER_KEY=made-up');
    expect(refused).toHaveBeenCalledWith(expect.any(RefusedCopy));
  });

  it('deletes and refuses a directory', async () => {
    const handle = await handleOf(
      regularFilesOut(
        providerHanding((hostPath) => {
          memfs.mkdirSync(hostPath, { recursive: true });
          memfs.writeFileSync(`${hostPath}/inside`, 'x');
        }),
        () => {}
      )
    );

    await expect(handle.copyFileOut(SESSION, '/host/abc.jsonl')).rejects.toThrow(RefusedCopy);

    expect(memfs.existsSync('/host/abc.jsonl')).toBe(false);
  });
});
