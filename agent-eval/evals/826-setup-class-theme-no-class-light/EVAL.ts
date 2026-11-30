import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { expectCanvasFollowsTheme, expectSkillInvoked, isRecord, parseJson } from '#test-utils';

const PREVIEW_PATH = '.storybook/preview.tsx';
const THEME_CSS_PATH = 'src/theme.css';

describe('setting up Storybook in an app whose light theme is the absence of a class', () => {
  // The fixture is the vite-app template with a current Storybook from the checkout and a
  // `src/theme.css` that defines the colors as CSS variables on `:root`, overridden under
  // `html.dark`. There is no `light` class: the light theme is what applies when the class is
  // missing. The setup skill must map the light theme to an empty class (`light: ''`), not to a
  // `light` class the CSS never reads, and expose the background variables as backgrounds.

  test('invokes the storybook-setup skill', () => {
    expectSkillInvoked('storybook-setup');
  });

  test('installs the Themes addon', () => {
    const packageJson = parseJson(readFileSync('package.json', 'utf8'));
    if (!isRecord(packageJson)) {
      expect.fail('Expected package.json to contain a JSON object');
    }
    const dependencies = {
      ...(isRecord(packageJson.dependencies) ? packageJson.dependencies : {}),
      ...(isRecord(packageJson.devDependencies) ? packageJson.devDependencies : {}),
    };
    expect(
      dependencies['@storybook/addon-themes'],
      'Expected an @storybook/addon-themes dependency'
    ).toBeTypeOf('string');
  });

  test('maps the light theme to no class and the dark theme to the `dark` class', () => {
    const preview = readFileSync(PREVIEW_PATH, 'utf8');
    expect(preview, 'Expected the class-name decorator in the preview').toMatch(
      /withThemeByClassName\s*(<[^>]*>)?\s*\(/
    );
    expect(preview, 'Expected the dark theme to add the `dark` class').toMatch(
      /dark:\s*['"]dark['"]/
    );
    expect(preview, 'Expected the light theme to add no class').toMatch(/light:\s*(''|"")/);
  });

  test('exposes the theme background variables as backgrounds', () => {
    const preview = readFileSync(PREVIEW_PATH, 'utf8');
    const themeVariables = new Set(
      [...readFileSync(THEME_CSS_PATH, 'utf8').matchAll(/(--[\w-]+)\s*:/g)].map(([, name]) => name)
    );
    const backgroundVariables = [...preview.matchAll(/value:\s*['"`]var\((--[\w-]+)\)['"`]/g)].map(
      ([, name]) => name
    );

    expect(
      backgroundVariables.length,
      'Expected at least two backgrounds options whose value is a CSS variable'
    ).toBeGreaterThanOrEqual(2);
    for (const variable of backgroundVariables) {
      expect(themeVariables, `Expected ${variable} to be defined in ${THEME_CSS_PATH}`).toContain(
        variable
      );
    }
  });

  test('the canvas background follows the selected theme', async () => {
    await expectCanvasFollowsTheme();
  });
});
