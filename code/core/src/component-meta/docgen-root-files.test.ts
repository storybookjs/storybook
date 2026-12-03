import { describe, expect, it } from 'vitest';

import { createDocgenRootSelector } from './docgen-root-files.ts';

const isRoot = (fileName: string, text: string, owns = true) =>
  createDocgenRootSelector({ ownsFile: () => owns, readFile: () => text }).isRoot(fileName);

describe('createDocgenRootSelector', () => {
  it('roots on a story file only when the project owns it', () => {
    expect(isRoot('/p/Button.stories.tsx', `export default {};`)).toBe(true);
    expect(isRoot('/p/Button.stories.tsx', `export default {};`, false)).toBe(false);
    expect(
      isRoot('/p/app/A.stories.tsx', `import * as B from './B.stories';\nexport default {};`, false)
    ).toBe(false);
  });

  it('skips a module that only imports and exports', () => {
    expect(isRoot('/p/Button.tsx', `import React from 'react';\nexport const Button = 1;`)).toBe(
      false
    );
    expect(isRoot('/p/api.ts', `export = handler;`)).toBe(false);
    expect(isRoot('/p/types.d.ts', `export interface Props {}`)).toBe(false);
    expect(isRoot('/p/meta.ts', `if (import.meta.env.DEV) {}`)).toBe(false);
    expect(isRoot('/p/server.mts', `const x = 1;`)).toBe(false);
    expect(isRoot('/p/data.json', `{}`)).toBe(false);
  });

  it('roots on a module that augments a module or the global scope', () => {
    expect(isRoot('/p/theme.ts', `export {};\ndeclare module './Button' {}`)).toBe(true);
    expect(isRoot('/p/env.ts', `export {};\ndeclare global { interface Window {} }`)).toBe(true);
    expect(isRoot('/p/umd.d.ts', `export as namespace Lib;\nexport {};`)).toBe(true);
    expect(isRoot('/p/setup.ts', `/// <reference types="vite/client" />\nexport {};`)).toBe(true);
  });

  it('roots on a script, whose declarations are global', () => {
    expect(isRoot('/p/globals.d.ts', `declare const __APP__: string;`)).toBe(true);
    expect(isRoot('/p/public/worker.js', `self.addEventListener('install', () => {});`)).toBe(true);
    expect(
      isRoot('/p/typings.d.ts', `declare namespace API {\n  export interface User {}\n}`)
    ).toBe(true);
    expect(isRoot('/p/typings.d.ts', `declare namespace API {\nexport interface User {}\n}`)).toBe(
      true
    );
  });

  it('reads comments and strings as text, not as code', () => {
    expect(
      isRoot('/p/globals.d.ts', `// import.meta is unavailable here\ninterface AmbientProps {}`)
    ).toBe(true);
    expect(isRoot('/p/legacy.ts', `/*\nexport const a = 1;\n*/\nconst LEGACY = 1;`)).toBe(true);
    expect(isRoot('/p/legacy.ts', `const help = \`\nexport FOO=1\n\`;`)).toBe(true);
  });

  it('keeps a script that aliases a namespace a script', () => {
    expect(isRoot('/p/legacy.d.ts', `import Props = API.Props;\ndeclare const props: Props;`)).toBe(
      true
    );
    expect(isRoot('/p/api.ts', `import fs = require('fs');\nconst x = fs;`)).toBe(false);
  });

  it('roots on a file that imports a package for its augmentations', () => {
    expect(isRoot('/p/theme.ts', `import type {} from '@mui/lab/themeAugmentation';`)).toBe(true);
    expect(isRoot('/p/styled.d.ts', `import 'styled-components/cssprop';`)).toBe(true);
    expect(isRoot('/p/Button.tsx', `import 'normalize.css';\nexport const Button = 1;`)).toBe(
      false
    );
  });

  it('roots on a file that imports a story', () => {
    expect(isRoot('/p/Button.test.tsx', `import * as stories from './Button.stories';`)).toBe(true);
  });

  it('skips a CommonJS module', () => {
    expect(isRoot('/p/config.js', `module.exports = { plugins: [] };`)).toBe(false);
    expect(isRoot('/p/build.js', `const fs = require('fs');`)).toBe(false);
  });

  it('skips a file it cannot read', () => {
    expect(
      createDocgenRootSelector({ ownsFile: () => true, readFile: () => undefined }).isRoot(
        '/p/gone.ts'
      )
    ).toBe(false);
  });

  it('reads a file again after `invalidate`, and asks for ownership every time', () => {
    let text = `export {};`;
    let owns = true;
    const selector = createDocgenRootSelector({ ownsFile: () => owns, readFile: () => text });

    expect(selector.isRoot('/p/env.ts')).toBe(false);
    text = `export {};\ndeclare global {}`;
    expect(selector.isRoot('/p/env.ts')).toBe(false);
    selector.invalidate('/p/env.ts');
    expect(selector.isRoot('/p/env.ts')).toBe(true);

    expect(selector.isRoot('/p/A.stories.tsx')).toBe(true);
    owns = false;
    expect(selector.isRoot('/p/A.stories.tsx')).toBe(false);
  });
});
