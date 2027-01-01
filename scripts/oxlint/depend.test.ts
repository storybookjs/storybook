import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';

import depend from './depend.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

tester.run('ban-dependencies', depend.rules['ban-dependencies'], {
  valid: [
    "import 'lodash-alternative';",
    "import 'handlebars';",
    "export * from 'lodash';",
    "require.resolve('lodash');",
    'import Lib = Namespace.Lib;',
    'require(name);',
    'import(name);',
    {
      code: "import 'example/tools-extra';",
      options: [{ modules: ['example/tools'] }],
    },
  ],
  invalid: [
    {
      code: "import 'example/tools'; import '@org/package/private/helper';",
      options: [{ modules: ['example/tools', '@org/package/private'] }],
      errors: [{ message: /"example\/tools"/ }, { message: /"@org\/package\/private"/ }],
    },
    {
      code: "import 'handlebars/runtime';",
      options: [{ modules: ['handlebars'] }],
      errors: [{ message: /"handlebars" is a banned dependency/ }],
    },
    {
      code: "import type { Foo } from 'lodash/fp';",
      options: [{ modules: ['lodash'] }],
      errors: [{ message: /"lodash".*lodash-underscore\.md/ }],
    },
    {
      code: "require('array-includes');",
      errors: [{ message: /Array\.prototype\.includes/ }],
    },
    {
      code: "await import('array-last');",
      errors: [{ message: /arr\.at\(-1\)/ }],
    },
    {
      code: "import spawn = require('@jsdevtools/ez-spawn/subpath');",
      errors: [{ message: /"@jsdevtools\/ez-spawn".*ez-spawn\.md/ }],
    },
  ],
});
