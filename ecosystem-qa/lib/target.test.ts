import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { cycleBranchName } from './cycle.ts';
import {
  buildUrl,
  collectedTarget,
  resolveBuild,
  upgradeTarget,
  newestStableBelow,
} from './target.ts';

const COMMIT = '3435e27065c0fd8e123c0251783882de4db00c1f';

const scratch = mkdtempSync(join(tmpdir(), 'ecosystem-qa-target-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

// A tarball as npm packs it, made by the system tar, with a file before the manifest.
const packed = (manifest: object | string): Buffer => {
  const dir = mkdtempSync(join(scratch, 'pack-'));
  mkdirSync(join(dir, 'package/dist'), { recursive: true });
  writeFileSync(join(dir, 'package/dist/index.js'), 'x'.repeat(1300));
  writeFileSync(
    join(dir, 'package/package.json'),
    typeof manifest === 'string' ? manifest : JSON.stringify(manifest)
  );
  execFileSync('tar', ['-czf', 'build.tgz', 'package/dist/index.js', 'package/package.json'], {
    cwd: dir,
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  });
  return readFileSync(join(dir, 'build.tgz'));
};

const answering = (status: number, body: Buffer | null = null) =>
  vi.fn(async (_url: string) => new Response(body, { status }));

const SHORT = COMMIT.slice(0, 7);
const TARBALL = packed({ name: 'storybook', version: '11.1.0-alpha.2' });
const committed = (sha: string) =>
  vi.fn((_ref: string) => ({ sha, commit: { committer: { date: '2026-12-14T10:00:00Z' } } }));
const noLookup = vi.fn((ref: string): never => {
  throw new Error(`asked GitHub for ${ref}`);
});

describe('resolveBuild', () => {
  it.each([
    SHORT,
    `https://pkg.pr.new/storybook@${SHORT}`,
    `https://pkg.pr.new/create-storybook@${SHORT}`,
    `https://pkg.pr.new/storybookjs/storybook/storybook@${SHORT}`,
    ` ${SHORT}\n`,
  ])(
    'resolves %j, as a canary comment names a build, to its full commit and version',
    async (given) => {
      const load = answering(200, TARBALL);
      const commitOf = committed(COMMIT);

      await expect(resolveBuild(given, load, commitOf)).resolves.toEqual({
        commit: COMMIT,
        version: '11.1.0-alpha.2',
      });
      expect(commitOf).toHaveBeenCalledWith(SHORT);
      expect(load).toHaveBeenCalledWith(buildUrl(COMMIT));
    }
  );

  it('takes a full SHA as it is, without asking GitHub', async () => {
    await expect(resolveBuild(COMMIT, answering(200, TARBALL), noLookup)).resolves.toEqual({
      commit: COMMIT,
      version: '11.1.0-alpha.2',
    });
  });

  it.each([
    'f9e865',
    'F9E865B',
    'main',
    `${SHORT}; echo hi`,
    `https://example.com/storybook@${SHORT}`,
  ])('refuses %j before it asks anything', async (given) => {
    const load = answering(200, TARBALL);

    await expect(resolveBuild(given, load, noLookup)).resolves.toEqual({
      refusal: expect.stringMatching(/^A build is the commit SHA .* found "/),
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('refuses a SHA that names no commit, with why gh failed', async () => {
    const load = answering(200, TARBALL);
    const commitOf = vi.fn((ref: string): never => {
      throw new Error(`Command failed: gh api repos/storybookjs/storybook/commits/${ref}`);
    });

    await expect(resolveBuild(SHORT, load, commitOf)).resolves.toEqual({
      refusal: `No commit ${SHORT} in storybookjs/storybook: Command failed: gh api repos/storybookjs/storybook/commits/${SHORT}`,
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('refuses an answer that names another commit than the short SHA', async () => {
    const other = 'f'.repeat(40);

    await expect(resolveBuild(SHORT, answering(200, TARBALL), committed(other))).resolves.toEqual({
      refusal: `GitHub answered the commit ${other} for ${SHORT}.`,
    });
  });

  it('refuses a build that pkg.pr.new does not have and says how one comes to exist', async () => {
    const found = await resolveBuild(COMMIT, answering(404), noLookup);

    expect(found).toEqual({
      refusal: expect.stringMatching(
        /^https:\/\/pkg\.pr\.new\/storybook@3435e27\S+ does not exist\. .*every push to next.*labelled ci:canary\.$/
      ),
    });
  });

  it('refuses a tarball whose package.json carries no Storybook version', async () => {
    await expect(
      resolveBuild(COMMIT, answering(200, packed({ name: 'storybook', version: 'next' })), noLookup)
    ).resolves.toEqual({
      refusal: `${buildUrl(COMMIT)} holds no package.json with a Storybook version.`,
    });
  });

  it.each([
    ['a body that is no gzip', answering(200, Buffer.from('<html>')), /incorrect header check/],
    ['a package.json that is no JSON', answering(200, packed('{')), /JSON/],
    [
      'a request that fails',
      vi.fn(async (_url: string): Promise<Response> => {
        throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') });
      }),
      /fetch failed: getaddrinfo ENOTFOUND/,
    ],
  ])('refuses %s and names the cause', async (_case, load, cause) => {
    const found = await resolveBuild(COMMIT, load, noLookup);

    expect(found).toEqual({ refusal: expect.stringContaining(`${buildUrl(COMMIT)} `) });
    expect(found).toEqual({ refusal: expect.stringMatching(cause) });
  });
});

describe('collectedTarget', () => {
  it('takes a release, or a build by its full SHA', () => {
    expect(collectedTarget('11.1.0-alpha.2', undefined)).toEqual({ version: '11.1.0-alpha.2' });
    expect(collectedTarget('11.1.0-alpha.2', COMMIT)).toEqual({
      version: '11.1.0-alpha.2',
      build: COMMIT,
    });
  });

  it.each([SHORT, '', `https://pkg.pr.new/storybook@${SHORT}`])(
    'refuses the build %j, because only the plan job resolves a short one',
    (build) => {
      expect(() => collectedTarget('11.1.0-alpha.2', build)).toThrow('full 40-character SHA');
    }
  );

  it('refuses a version that is no Storybook version', () => {
    expect(() => collectedTarget('next', COMMIT)).toThrow();
  });
});

describe('upgradeTarget of a build', () => {
  it.each(['npm', 'pnpm', 'yarn', 'bun'] as const)(
    'runs the CLI of the build with %s, never the release of the same version',
    (packageManager) => {
      const target = upgradeTarget({ version: '11.0.0-beta.3', build: COMMIT }, packageManager);

      expect(target.cli).toBe(`npx --yes --allow-remote=all ${buildUrl(COMMIT)}`);
      expect(target.npxCli).toBe(target.cli);
      expect(`${target.title}${target.upgradeNote}`).toContain(COMMIT);
    }
  );

  it('reads the migration guide at the commit and keeps its cycle apart from the release', () => {
    const release = upgradeTarget({ version: '11.0.0-beta.3' }, 'npm');
    const build = upgradeTarget({ version: '11.0.0-beta.3', build: COMMIT }, 'npm');

    expect(build.guideRef).toBe(COMMIT);
    expect(cycleBranchName(build.cycleName, 'linux', 'claude')).not.toBe(
      cycleBranchName(release.cycleName, 'linux', 'claude')
    );
  });
});

describe('newestStableBelow', () => {
  const published = ['10.6.11', '11.0.8', '11.0.10', '11.1.0', '11.1.1', '11.2.0-alpha.1'];

  it.each([
    ['11.1.0-alpha.2', '11.0.10'],
    ['11.1.0', '11.0.10'],
    ['11.1.1', '11.1.0'],
    ['11.2.0-alpha.1', '11.1.1'],
    ['10.6.11', undefined],
  ])('compares %s with %s', (version, stable) => {
    expect(newestStableBelow(version, published)).toBe(stable);
  });
});
