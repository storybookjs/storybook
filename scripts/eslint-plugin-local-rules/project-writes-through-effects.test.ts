import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';

import rule from './project-writes-through-effects.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { sourceType: 'module', parserOptions: { lang: 'ts' } },
});

const fsWrite = [{ messageId: 'fsWrite' }];

ruleTester.run('project-writes-through-effects', rule, {
  valid: [
    "import { existsSync, readFileSync } from 'node:fs';",
    "import { readFile } from 'node:fs/promises';",
    "import fs from 'node:fs/promises'; await fs.readFile('a');",
    "import * as fs from 'node:fs'; fs.existsSync('a');",
    "import type { WriteStream } from 'node:fs';",
    "await effects.writeFile('a', 'b');",
  ],
  invalid: [
    { code: "import { writeFile } from 'node:fs/promises';", errors: fsWrite },
    { code: "import { readFileSync, rmSync } from 'fs';", errors: fsWrite },
    { code: "import fs from 'node:fs/promises'; await fs.writeFile('a', 'b');", errors: fsWrite },
    { code: "import * as fs from 'node:fs'; fs.unlinkSync('a');", errors: fsWrite },
    { code: "import { promises } from 'node:fs'; await promises.rm('a');", errors: fsWrite },
    { code: "import fs from 'node:fs'; await fs.promises.cp('a', 'b');", errors: fsWrite },
  ],
});
