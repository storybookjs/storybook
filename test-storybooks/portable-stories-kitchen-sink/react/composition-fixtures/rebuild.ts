import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { createSync } from 'tar';

const fixtures = [
  { version: '7.6.18', buttonTitle: '@components/Button', extraFiles: ['stories.json'] },
  { version: '8.0.0', buttonTitle: '@blocks/examples/Button', extraFiles: [] },
];

const archives = new Map<string, Buffer>();

for (const { version, buttonTitle, extraFiles } of fixtures) {
  const cwd = mkdtempSync(join(tmpdir(), 'storybook-ref-'));
  try {
    const dependencies = {
      storybook: version,
      '@storybook/preview-api': version,
      '@storybook/react-vite': version,
      react: '18.3.1',
      'react-dom': '18.3.1',
      vite: '4.5.3',
    };
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, dependencies }));
    mkdirSync(join(cwd, '.storybook'));
    writeFileSync(
      join(cwd, '.storybook/main.js'),
      "export default { stories: ['../*.stories.jsx'], framework: '@storybook/react-vite', addons: [] };"
    );
    writeFileSync(
      join(cwd, 'Badge.stories.jsx'),
      `import React from 'react';
       export default { title: '@components/Badge' };
       export const Default = () => <span>Default</span>;`
    );
    writeFileSync(
      join(cwd, 'Button.stories.jsx'),
      `import React from 'react';
       import { useArgs } from '@storybook/preview-api';
       export default { title: '${buttonTitle}' };
       export const Primary = {
         args: { label: 'Primary' },
         argTypes: { label: { control: 'text' } },
         render: function Button({ label }) {
           const [, updateArgs] = useArgs();
           return <button onClick={() => updateArgs({ label: label + ' clicked' })}>{label}</button>;
         },
       };`
    );
    for (let i = 1; i <= 32; i++) {
      writeFileSync(
        join(cwd, `Row${i}.stories.jsx`),
        `export default { title: '@components/Row${i}' }; export const Example = () => 'Example';`
      );
    }

    execFileSync(
      'npm',
      ['install', '--ignore-scripts', '--no-fund', '--no-audit', '--before=2024-06-23T00:00:00Z'],
      { cwd, stdio: 'inherit' }
    );
    execFileSync(process.execPath, ['node_modules/storybook/index.js', 'build', '--quiet'], {
      cwd,
      stdio: 'inherit',
      env: { ...process.env, CI: '1', STORYBOOK_DISABLE_TELEMETRY: '1' },
    });

    const output = join(cwd, 'storybook-static');
    const iframe = join(output, 'iframe.html');
    writeFileSync(
      iframe,
      readFileSync(iframe, 'utf8').replace(/<link[^>]*sb-common-assets\/[^>]*>/g, '')
    );
    copyFileSync(join(cwd, 'node_modules/react/LICENSE'), join(output, 'LICENSE.react'));
    const files = [
      'LICENSE.react',
      'iframe.html',
      'index.json',
      ...extraFiles,
      'sb-preview/runtime.js',
      ...readdirSync(join(output, 'assets'))
        .sort()
        .map((file) => `assets/${file}`),
    ];
    const archive = createSync({ cwd: output, portable: true, noMtime: true, gzip: true }, files);
    archives.set(version, Buffer.concat([...archive]));
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
}

for (const [version, archive] of archives) {
  writeFileSync(join(import.meta.dirname, `${version}.tgz`), archive);
}
