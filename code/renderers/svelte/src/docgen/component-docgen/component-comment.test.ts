// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { dedentComment, readComponentDescription } from './component-comment.ts';

describe('dedentComment', () => {
  it('removes the indentation that the lines after the first share', () => {
    expect(dedentComment(' A tag.\n\n    Use it in lists.\n      - nested\n  ')).toBe(
      'A tag.\n\nUse it in lists.\n  - nested'
    );
  });

  it('keeps a comment on one line as it is, without the outer spaces', () => {
    expect(dedentComment(' A tag. ')).toBe('A tag.');
  });
});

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
