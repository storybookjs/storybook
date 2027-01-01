import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { fs, vol } from 'memfs';
import { dedent } from 'ts-dedent';

import type { JsPackageManager } from '../js-package-manager/JsPackageManager.ts';
import { HandledError } from './HandledError.ts';
import { removeAddon } from './remove.ts';

vi.mock('node:fs', { spy: true });
vi.mock('node:fs/promises', { spy: true });

const CONFIG_DIR = resolve('/project/.storybook');
const MAIN = resolve('/project/.storybook/main.ts');
const ADDON = '@storybook/addon-svelte-csf';

const mainConfigFile = (addons: string) => dedent`
  export default {
    addons: [${addons}],
  };
`;

describe('removeAddon', () => {
  const packageManager = {
    removeDependencies: vi.fn(),
    installDependencies: vi.fn(),
  } as unknown as JsPackageManager;

  const remove = ({ skipInstall = true } = {}) =>
    removeAddon(ADDON, { packageManager, configDir: CONFIG_DIR, skipInstall });

  beforeEach(() => {
    vol.reset();
    vi.mocked(existsSync).mockImplementation(fs.existsSync as typeof existsSync);
    vi.mocked(readFile).mockImplementation(fs.promises.readFile as typeof readFile);
    vi.mocked(writeFile).mockImplementation(fs.promises.writeFile as typeof writeFile);
    vi.mocked(packageManager.removeDependencies).mockReset().mockResolvedValue(undefined);
    vi.mocked(packageManager.installDependencies).mockReset().mockResolvedValue(undefined);
    vi.mocked(logger.error).mockClear();
  });

  it('removes the addon from the dependencies and from addons', async () => {
    vol.fromJSON({ [MAIN]: mainConfigFile(`'@storybook/addon-docs', '${ADDON}'`) });

    await remove();

    expect(packageManager.removeDependencies).toHaveBeenCalledWith([ADDON]);
    expect(fs.readFileSync(MAIN, 'utf8')).toContain("addons: ['@storybook/addon-docs']");
  });

  it.each([
    ['its preset', `'${ADDON}/preset'`],
    ['an absolute path to it', `'/project/node_modules/${ADDON}/dist/preset.js'`],
    ['the object form', `{ name: '${ADDON}', options: { legacyTemplate: true } }`],
    ['the addon twice', `'${ADDON}', '${ADDON}/preset'`],
  ])('removes an entry that names %s', async (_, entry) => {
    vol.fromJSON({ [MAIN]: mainConfigFile(`'@storybook/addon-docs', ${entry}`) });

    await remove();

    expect(fs.readFileSync(MAIN, 'utf8')).toContain("addons: ['@storybook/addon-docs']");
  });

  it.each([
    ['does not list the addon', mainConfigFile(`'@storybook/addon-docs'`)],
    ['lists a relative preset', mainConfigFile(`'@storybook/addon-docs', './local-preset.js'`)],
    ['has an empty addons list', mainConfigFile('')],
    ['has no addons', `export default { framework: '@storybook/svelte-vite' };`],
  ])('only uninstalls the addon when the main config %s', async (_, main) => {
    vol.fromJSON({ [MAIN]: main });

    await remove();

    expect(packageManager.removeDependencies).toHaveBeenCalledWith([ADDON]);
    expect(fs.readFileSync(MAIN, 'utf8')).toBe(main);
  });

  it('removes the addon from a constant that only addons refers to', async () => {
    vol.fromJSON({
      [MAIN]: dedent`
        const list = ['@storybook/addon-docs', '${ADDON}'];
        const addons = list;
        export default { addons };
      `,
    });

    await remove();

    expect(fs.readFileSync(MAIN, 'utf8')).toContain("const list = ['@storybook/addon-docs'];");
  });

  it.each([
    ['a conditional', `export default { addons: process.env.DOCS ? ['${ADDON}'] : [] };`],
    ['a call', `export default { addons: getAddons() };`],
    ['a filtered list', `export default { addons: ['${ADDON}', false].filter(Boolean) };`],
    ['a function', `export default { addons: async () => ['${ADDON}'] };`],
    [
      'a constant that other code changes',
      `const addons = [];\naddons.push('${ADDON}');\nexport default { addons };`,
    ],
    ['a list with a spread', `export default { addons: [...shared, '${ADDON}'] };`],
    [
      'possibly part of a spread config',
      `import { shared } from './shared';\nexport default { ...shared };`,
    ],
  ])('changes nothing and rejects when addons is %s', async (_, main) => {
    vol.fromJSON({ [MAIN]: main });

    await expect(remove({ skipInstall: false })).rejects.toThrow(HandledError);

    expect(packageManager.removeDependencies).not.toHaveBeenCalled();
    expect(packageManager.installDependencies).not.toHaveBeenCalled();
    expect(fs.readFileSync(MAIN, 'utf8')).toBe(main);
  });

  it.each([
    ['a conditional entry', `docs && '${ADDON}'`, `addons[0] (docs && '${ADDON}')`],
    ['a computed name', `'${ADDON}', { name: getName() }`, 'addons[1] ({ name: getName() })'],
    [
      'a path built at run time',
      `'${ADDON}', path.resolve(__dirname, './local-preset')`,
      "addons[1] (path.resolve(__dirname, './local-preset'))",
    ],
    ['an empty slot', `, '${ADDON}'`, 'addons[0] (an empty slot)'],
  ])('changes nothing and names the entry when addons has %s', async (_, addons, entry) => {
    vol.fromJSON({ [MAIN]: mainConfigFile(addons) });

    const error = await remove({ skipInstall: false }).catch((e) => e);

    expect(error).toBeInstanceOf(HandledError);
    expect(error.message).toContain(`: Cannot tell whether ${entry} is '${ADDON}'\n`);
    expect(packageManager.removeDependencies).not.toHaveBeenCalled();
    expect(packageManager.installDependencies).not.toHaveBeenCalled();
    expect(fs.readFileSync(MAIN, 'utf8')).toBe(mainConfigFile(addons));
  });

  it('says once how to remove the addon by hand when it cannot edit addons', async () => {
    vol.fromJSON({ [MAIN]: mainConfigFile('getAddon()') });

    const error = await remove().catch((e) => e);

    expect(error.message).toBe(dedent`
      Could not remove '${ADDON}' from the addons field of ${MAIN}: Cannot tell whether addons[0] (getAddon()) is '${ADDON}'

      Remove the addon from this file by hand, then uninstall the package with your package manager.
    `);
    expect(vi.mocked(logger.error).mock.calls).toEqual([[error.message]]);
  });

  it('does not uninstall the addon when it cannot write the main config', async () => {
    vol.fromJSON({ [MAIN]: mainConfigFile(`'${ADDON}'`) });
    vi.mocked(writeFile).mockRejectedValue(new Error('EACCES: permission denied'));

    await expect(remove()).rejects.toThrow('EACCES: permission denied');

    expect(packageManager.removeDependencies).not.toHaveBeenCalled();
  });

  it('writes the main config before it uninstalls the addon', async () => {
    vol.fromJSON({ [MAIN]: mainConfigFile(`'${ADDON}'`) });
    let mainOnUninstall: unknown;
    vi.mocked(packageManager.removeDependencies).mockImplementation(async () => {
      mainOnUninstall = fs.readFileSync(MAIN, 'utf8');
    });

    await remove();

    expect(mainOnUninstall).toBe(mainConfigFile(''));
  });

  it.each(['removeDependencies', 'installDependencies'] as const)(
    'says how to finish and keeps the error when %s fails after the main config changed',
    async (step) => {
      vol.fromJSON({ [MAIN]: mainConfigFile(`'${ADDON}'`) });
      const failure = new Error('registry unavailable');
      vi.mocked(packageManager[step]).mockRejectedValue(failure);

      await expect(remove({ skipInstall: false })).rejects.toBe(failure);

      expect(vi.mocked(logger.error).mock.calls).toEqual([
        [expect.stringContaining(`'${ADDON}' was removed from ${MAIN}`)],
      ]);
    }
  );

  it('does not claim that the main config changed when it did not list the addon', async () => {
    vol.fromJSON({ [MAIN]: mainConfigFile(`'@storybook/addon-docs'`) });
    vi.mocked(packageManager.installDependencies).mockRejectedValue(new Error('offline'));

    await expect(remove({ skipInstall: false })).rejects.toThrow('offline');

    expect(logger.error).not.toHaveBeenCalled();
  });
});
