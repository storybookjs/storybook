import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  expectBackgroundsUseThemeVariables,
  expectCanvasFollowsTheme,
  expectDependency,
  expectSkillInvoked,
  propertyPattern,
} from '#test-utils';

const PREVIEW_PATH = '.storybook/preview.tsx';
const THEME_CSS_PATH = 'src/theme.css';

describe('setting up Storybook in an app that switches themes with a data attribute', () => {
  // The fixture is the vite-app template with a current Storybook from the checkout and a
  // `src/theme.css` that defines the colors as CSS variables, with a dark set under
  // `html[data-mode='dark']`. The setup skill must notice the switch, add the Themes addon with the
  // data-attribute decorator, and expose the background variables as backgrounds, so that the
  // canvas follows the selected theme instead of staying white in dark mode. The app paints its page
  // background on its own wrapper, not on <body>, so only the backgrounds tool can color the canvas.

  test('invokes the storybook-setup skill', () => {
    expectSkillInvoked('storybook-setup');
  });

  test('installs the Themes addon', () => {
    expectDependency('@storybook/addon-themes');
  });

  test('switches the theme through the data attribute the CSS reads', () => {
    const preview = readFileSync(PREVIEW_PATH, 'utf8');
    expect(preview, 'Expected the data-attribute decorator in the preview').toMatch(
      /withThemeByDataAttribute\s*(<[^>]*>)?\s*\(/
    );
    expect(preview, "Expected the decorator to set the CSS's data-mode attribute").toMatch(
      propertyPattern('attributeName', /['"]data-mode['"]/)
    );
    expect(preview, 'Expected a dark theme that sets the attribute to `dark`').toMatch(
      propertyPattern('dark', /['"]dark['"]/)
    );
  });

  test('exposes the theme background variables as backgrounds that follow the theme', () => {
    expectBackgroundsUseThemeVariables({ previewPath: PREVIEW_PATH, themeCssPath: THEME_CSS_PATH });
    expect(
      readFileSync(PREVIEW_PATH, 'utf8'),
      'Expected a default background in initialGlobals'
    ).toMatch(
      /initialGlobals['"]?\s*:\s*\{[\s\S]*?backgrounds['"]?\s*:\s*\{\s*['"]?value['"]?\s*:\s*['"][\w-]+['"]/
    );
  });

  test('the canvas background follows the selected theme', async () => {
    await expectCanvasFollowsTheme();
  });
});
