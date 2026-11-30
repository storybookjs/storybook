import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { expectCanvasFollowsTheme, expectSkillInvoked, isRecord, parseJson } from '#test-utils';

const PREVIEW_PATH = '.storybook/preview.tsx';
const THEME_CSS_PATH = 'src/theme.css';

const readPreview = () => readFileSync(PREVIEW_PATH, 'utf8');

describe('setting up Storybook in an app that switches themes with a data attribute', () => {
  // The fixture is the vite-app template with a current Storybook from the checkout and a
  // `src/theme.css` that defines the colors as CSS variables, with a dark set under
  // `html[data-mode='dark']`. The setup skill must notice the switch, add the Themes addon with the
  // data-attribute decorator, and expose the background variables as backgrounds, so that the
  // canvas follows the selected theme instead of staying white in dark mode.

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

  test('switches the theme through the data attribute the CSS reads', () => {
    const preview = readPreview();
    expect(preview, 'Expected the data-attribute decorator in the preview').toMatch(
      /withThemeByDataAttribute\s*(<[^>]*>)?\s*\(/
    );
    expect(preview, "Expected the decorator to set the CSS's data-mode attribute").toMatch(
      /attributeName:\s*['"]data-mode['"]/
    );
    expect(preview, 'Expected a dark theme').toMatch(/dark/);
  });

  test('exposes the theme background variables as backgrounds that follow the theme', () => {
    const preview = readPreview();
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
    expect(preview, 'Expected a default background in initialGlobals').toMatch(
      /initialGlobals:\s*\{[\s\S]*?backgrounds:\s*\{\s*value:\s*['"][\w-]+['"]/
    );
  });

  test('the canvas background follows the selected theme', async () => {
    await expectCanvasFollowsTheme();
  });
});
