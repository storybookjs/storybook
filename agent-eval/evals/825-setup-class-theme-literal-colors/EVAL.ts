import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  expectCanvasFollowsTheme,
  expectDependency,
  expectSkillInvoked,
  propertyPattern,
} from '#test-utils';

const PREVIEW_PATH = '.storybook/preview.tsx';

describe('setting up Storybook in an app whose themes set colors literally, switched by a class', () => {
  // The fixture is the vite-app template with a current Storybook from the checkout and a
  // `src/theme.css` that writes every color per theme (no CSS variables), with the dark set under
  // `html.dark` and the light theme being the absence of that class. The setup skill must add the
  // Themes addon with the class-name decorator, map the light theme to no class, and still make
  // the canvas follow the theme even though there is no background variable to point at. The app
  // paints its page background on its own wrapper, not on <body>, so only the backgrounds tool can
  // color the canvas.

  test('invokes the storybook-setup skill', () => {
    expectSkillInvoked('storybook-setup');
  });

  test('installs the Themes addon', () => {
    expectDependency('@storybook/addon-themes');
  });

  test('switches the theme through the class the CSS reads, with no class for light', () => {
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

  test('the canvas background follows the selected theme', async () => {
    await expectCanvasFollowsTheme();
  });
});
