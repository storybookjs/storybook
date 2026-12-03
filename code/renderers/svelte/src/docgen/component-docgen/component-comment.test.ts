// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { readComponentDescription } from './component-comment.ts';

describe('readComponentDescription', () => {
  it('drops the indentation of an indented multi-line @component comment', async () => {
    const source = `<!--
  @component
  A small label for a category, such as Design or News.

  Use it in lists of posts.
      Indented four more spaces.
  @summary category label
-->
<span>Tag</span>`;

    expect(await readComponentDescription(source)).toMatchObject({
      description:
        'A small label for a category, such as Design or News.\n\nUse it in lists of posts.\n    Indented four more spaces.',
      summary: 'category label',
    });
  });

  it('keeps a nested list nested', async () => {
    const source = `<!--
  @component
  - Parent
    - Child
-->
<span>Tag</span>`;

    expect((await readComponentDescription(source))?.description).toBe('- Parent\n  - Child');
  });

  it('dedents the lines after a description that starts on the @component line', async () => {
    const source = `<!-- @component A small label.
    Use it in lists of posts.
-->
<span>Tag</span>`;

    expect((await readComponentDescription(source))?.description).toBe(
      'A small label.\nUse it in lists of posts.'
    );
  });
});
