import { readFileSync } from 'node:fs';

import type { Options, SecurityConfig } from 'storybook/internal/types';

import { describe, expect, it } from 'vitest';

import { transformIframeHtml } from './transform-iframe-html.ts';

const template = readFileSync(new URL('../input/iframe.html', import.meta.url), 'utf-8');

const createOptions = (security?: SecurityConfig, extra: Record<string, unknown> = {}) =>
  ({
    configType: 'PRODUCTION',
    configDir: '/project/.storybook',
    presets: {
      apply: async (extension: string) =>
        ({ security, stories: ['../src/**/*.stories.tsx'], ...extra })[extension],
    },
  }) as unknown as Options;

describe('transformIframeHtml', () => {
  it('flags the preview when security.insecureIframeMessaging is enabled', async () => {
    const html = await transformIframeHtml(
      template,
      createOptions({ insecureIframeMessaging: true })
    );

    expect(html).toContain('window["INSECURE_IFRAME_MESSAGING"] = true;');
  });

  it('writes a preview-head snippet containing dollar patterns into the final HTML verbatim', async () => {
    const snippet = '<meta content="a$$b$&c$`d$\'e">';

    const html = await transformIframeHtml(
      template,
      createOptions(undefined, { previewHead: snippet })
    );

    expect(html).toContain(snippet);
  });

  it('leaves the preview unflagged by default', async () => {
    const html = await transformIframeHtml(template, createOptions());

    expect(html).not.toContain('INSECURE_IFRAME_MESSAGING');
  });

  it.each([
    { base: undefined, expected: 'src="/@id/__x00__virtual:/@storybook/builder-vite/vite-app.js"' },
    {
      base: '/__storybook/',
      expected: 'src="/__storybook/@id/__x00__virtual:/@storybook/builder-vite/vite-app.js"',
    },
  ])('points the dev app entry at Vite base $base', async ({ base, expected }) => {
    const options = { ...createOptions(), configType: 'DEVELOPMENT' } as Options;

    expect(await transformIframeHtml(template, options, base)).toContain(expected);
  });
});
