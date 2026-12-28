import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import HtmlWebpackPlugin from 'html-webpack-plugin';
import { createFsFromVolume, Volume } from 'memfs';
import webpack from 'webpack';

import createPreviewConfig from './iframe-webpack.config.ts';

const presetValues: Record<string, unknown> = {
  core: {},
  env: {},
  stories: ['../src/**/*.stories.js'],
  previewMainTemplate: fileURLToPath(new URL('../../templates/preview.ejs', import.meta.url)),
};

const renderIframeHtml = async (configType: 'DEVELOPMENT' | 'PRODUCTION') => {
  const { plugins } = await createPreviewConfig({
    configType,
    configDir: '.storybook',
    typescriptOptions: {},
    presets: {
      apply: async (name: string, fallback?: unknown) => presetValues[name] ?? fallback,
    },
  } as unknown as Parameters<typeof createPreviewConfig>[0]);

  const compiler = webpack({
    mode: 'development',
    target: 'web',
    devtool: false,
    entry: 'data:text/javascript,',
    output: { path: '/dist' },
    plugins: plugins?.filter((plugin) => plugin instanceof HtmlWebpackPlugin),
  });
  const volume = new Volume();
  compiler.outputFileSystem = createFsFromVolume(
    volume
  ) as unknown as typeof compiler.outputFileSystem;

  await new Promise<void>((resolve, reject) => {
    compiler.run((error, stats) => {
      if (error || stats?.hasErrors()) {
        reject(error ?? new Error(stats?.toString({ all: false, errors: true })));
      } else {
        resolve();
      }
    });
  });
  await new Promise<void>((resolve, reject) =>
    compiler.close((error) => (error ? reject(error) : resolve()))
  );

  return volume.readFileSync('/dist/iframe.html', 'utf8');
};

it.each(['DEVELOPMENT', 'PRODUCTION'] as const)(
  'titles the preview "Storybook" in %s',
  async (configType) => {
    expect(await renderIframeHtml(configType)).toContain('<title>Storybook</title>');
  }
);
