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

describe('setting up Storybook in an app whose light theme is the absence of a class', () => {
  // The fixture is the vite-app template with a current Storybook from the checkout and a
  // `src/theme.css` that defines the colors as CSS variables on `:root`, overridden under
  // `html.dark`. There is no `light` class: the light theme is what applies when the class is
  // missing. The setup skill must map the light theme to an empty class (`light: ''`), not to a
  // `light` class the CSS never reads, and expose the background variables as backgrounds. The app
  // paints its page background on its own wrapper, not on <body>, so only the backgrounds tool can
  // color the canvas.

  test('invokes the storybook-setup skill', () => {
    expectSkillInvoked('storybook-setup');
  });

  test('installs the Themes addon', () => {
    expectDependency('@storybook/addon-themes');
  });

  test('maps the light theme to no class and the dark theme to the `dark` class', () => {
    const preview = readFileSync(PREVIEW_PATH, 'utf8');
    expect(preview, 'Expected the class-name decorator in the preview').toMatch(
      /withThemeByClassName\s*(<[^>]*>)?\s*\(/
    );
    expect(preview, 'Expected the dark theme to add the `dark` class').toMatch(
      propertyPattern('dark', /['"]dark['"]/)
    );
    expect(preview, 'Expected the light theme to add no class').toMatch(
      propertyPattern('light', /''|""/)
    );
  });

  test('exposes the theme background variables as backgrounds', () => {
    expectBackgroundsUseThemeVariables({ previewPath: PREVIEW_PATH, themeCssPath: THEME_CSS_PATH });
  });

  test('the canvas background follows the selected theme', async () => {
    await expectCanvasFollowsTheme();
  });
});
