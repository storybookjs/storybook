import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { cycleBranchName } from './cycle.ts';
import { buildUrl, buildVersion, resolveBuild, upgradeTarget } from './target.ts';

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

describe('buildVersion', () => {
  it('reads the version from the package.json in the tarball of the build', async () => {
    const load = answering(200, packed({ name: 'storybook', version: '11.0.0-beta.3' }));

    await expect(buildVersion(COMMIT, load)).resolves.toEqual({ version: '11.0.0-beta.3' });
    expect(load).toHaveBeenCalledWith(`https://pkg.pr.new/storybook@${COMMIT}`);
  });

  it('refuses a build that pkg.pr.new does not have and says how one comes to exist', async () => {
    const found = await buildVersion(COMMIT, answering(404));

    expect(found).toEqual({
      refusal: expect.stringMatching(
        /^https:\/\/pkg\.pr\.new\/storybook@3435e27\S+ does not exist\. .*every push to next.*labelled ci:canary\.$/
      ),
    });
  });

  it.each(['3435e27', 'main', `${COMMIT} `])(
    'refuses %j before it asks pkg.pr.new, because only a full SHA names one commit',
    async (commit) => {
      const load = answering(200);

      await expect(buildVersion(commit, load)).resolves.toEqual({
        refusal: expect.stringContaining('full 40-character SHA'),
      });
      expect(load).not.toHaveBeenCalled();
    }
  );

  it('refuses a tarball whose package.json carries no Storybook version', async () => {
    await expect(
      buildVersion(COMMIT, answering(200, packed({ name: 'storybook', version: 'next' })))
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
    const found = await buildVersion(COMMIT, load);

    expect(found).toEqual({ refusal: expect.stringContaining(`${buildUrl(COMMIT)} `) });
    expect(found).toEqual({ refusal: expect.stringMatching(cause) });
  });
});

describe('resolveBuild', () => {
  const SHORT = COMMIT.slice(0, 7);
  const COMMITS_API = `https://api.github.com/repos/storybookjs/storybook/commits/${SHORT}`;
  const TARBALL = packed({ name: 'storybook', version: '11.1.0-alpha.2' });
  // The commits API for the short SHA, and pkg.pr.new for the full one.
  const serving = (api: Response) =>
    vi.fn(async (url: string, _init?: RequestInit) =>
      url === COMMITS_API ? api : new Response(TARBALL, { status: 200 })
    );

  it.each([
    SHORT,
    `https://pkg.pr.new/storybook@${SHORT}`,
    `https://pkg.pr.new/create-storybook@${SHORT}`,
    `https://pkg.pr.new/storybookjs/storybook/storybook@${SHORT}`,
    ` ${SHORT}\n`,
  ])(
    'resolves %j, as a canary comment names a build, to its full commit and version',
    async (given) => {
      const load = serving(Response.json({ sha: COMMIT }));

      await expect(resolveBuild(given, load, 'token')).resolves.toEqual({
        commit: COMMIT,
        version: '11.1.0-alpha.2',
      });
      expect(load).toHaveBeenCalledWith(COMMITS_API, {
        headers: { accept: 'application/vnd.github+json', authorization: 'Bearer token' },
      });
      expect(load).toHaveBeenCalledWith(buildUrl(COMMIT));
    }
  );

  it('asks the commits API without a token when none is set', async () => {
    const load = serving(Response.json({ sha: COMMIT }));

    await resolveBuild(SHORT, load, undefined);

    expect(load).toHaveBeenCalledWith(COMMITS_API, {
      headers: { accept: 'application/vnd.github+json' },
    });
  });

  it('takes a full SHA as it is, without the commits API', async () => {
    const load = serving(Response.json({}, { status: 500 }));

    await expect(resolveBuild(COMMIT, load, undefined)).resolves.toEqual({
      commit: COMMIT,
      version: '11.1.0-alpha.2',
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each([
    'f9e865',
    'F9E865B',
    'main',
    `${SHORT}; echo hi`,
    `https://example.com/storybook@${SHORT}`,
  ])('refuses %j before it asks anything', async (given) => {
    const load = serving(Response.json({ sha: COMMIT }));

    await expect(resolveBuild(given, load, undefined)).resolves.toEqual({
      refusal: expect.stringMatching(/^A build is the commit SHA .* found "/),
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('refuses a SHA that names no commit, with what GitHub says', async () => {
    const load = serving(
      Response.json({ message: `No commit found for SHA: ${SHORT}` }, { status: 422 })
    );

    await expect(resolveBuild(SHORT, load, undefined)).resolves.toEqual({
      refusal: `No commit found for SHA: ${SHORT} in storybookjs/storybook.`,
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('refuses an answer that names another commit than the short SHA', async () => {
    const load = serving(Response.json({ sha: 'f'.repeat(40) }));

    await expect(resolveBuild(SHORT, load, undefined)).resolves.toEqual({
      refusal: `${COMMITS_API} answered HTTP 200 without the commit ${SHORT}.`,
    });
  });

  it('refuses a commit that pkg.pr.new holds no build of', async () => {
    const load = vi.fn(async (url: string, _init?: RequestInit) =>
      url === COMMITS_API ? Response.json({ sha: COMMIT }) : new Response(null, { status: 404 })
    );

    await expect(resolveBuild(SHORT, load, undefined)).resolves.toEqual({
      refusal: expect.stringContaining(`${buildUrl(COMMIT)} does not exist.`),
    });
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
