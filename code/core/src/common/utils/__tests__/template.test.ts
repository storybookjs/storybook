import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { vol } from 'memfs';

import { getPreviewBodyTemplate, getPreviewHeadTemplate } from '../template.ts';

vi.mock('fs', async () => {
  const memfs = await vi.importActual('memfs');

  return { default: memfs.fs, ...(memfs as any).fs };
});

const HEAD_HTML_CONTENTS = '<script>console.log("custom script!");</script>';
const BASE_HTML_CONTENTS = '<script>console.log("base script!");</script>';

const BASE_BODY_HTML_CONTENTS = '<div>story contents</div>';
const BODY_HTML_CONTENTS = '<div>custom body contents</div>';

const BASE_CORE_PKG_DIR = join(import.meta.url, '..', '..', '..', '..', '..');

vi.mock('../../../shared/utils/module', () => {
  return {
    resolvePackageDir: () => BASE_CORE_PKG_DIR,
  };
});

afterEach(() => {
  vol.reset();
});

describe('server.getPreviewHeadHtml', () => {
  it('return an empty string when .storybook/preview-head.html does NOT exist', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-head.html`]: BASE_HTML_CONTENTS,
      config: {},
    });

    expect(getPreviewHeadTemplate('./config')).toEqual(BASE_HTML_CONTENTS);
  });

  it('return the contents of the file when .storybook/preview-head.html exists', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-head.html`]: BASE_HTML_CONTENTS,
      config: {
        'preview-head.html': HEAD_HTML_CONTENTS,
      },
    });

    expect(getPreviewHeadTemplate('./config')).toEqual(BASE_HTML_CONTENTS + HEAD_HTML_CONTENTS);
  });
});

describe('interpolation of environment variables', () => {
  it('writes a value that contains a dollar sign verbatim', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-head.html`]:
        '<meta content="%STORYBOOK_SECRET%">',
      config: {},
    });

    expect(getPreviewHeadTemplate('./config', { STORYBOOK_SECRET: 'pa$$word' })).toEqual(
      '<meta content="pa$$word">'
    );
  });

  it('writes a value that contains $& verbatim rather than the placeholder it matched', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-head.html`]:
        '<meta content="%STORYBOOK_SECRET%">',
      config: {},
    });

    expect(getPreviewHeadTemplate('./config', { STORYBOOK_SECRET: 'abc$&def' })).toEqual(
      '<meta content="abc$&def">'
    );
  });

  it('writes a value that contains a dollar-backtick verbatim rather than the text before it', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-body.html`]:
        '<div>%STORYBOOK_SECRET%</div>',
      config: {},
    });

    expect(getPreviewBodyTemplate('./config', { STORYBOOK_SECRET: 'abc$`def' })).toEqual(
      '<div>abc$`def</div>'
    );
  });

  it('writes every dollar pattern in a value verbatim', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-head.html`]:
        '<meta content="%STORYBOOK_SECRET%">',
      config: {},
    });

    expect(getPreviewHeadTemplate('./config', { STORYBOOK_SECRET: "a$$b$&c$`d$'e" })).toEqual(
      '<meta content="a$$b$&c$`d$\'e">'
    );
  });

  it('replaces every occurrence of a placeholder', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-head.html`]:
        '<meta content="%STORYBOOK_NAME%"><title>%STORYBOOK_NAME%</title>',
      config: {},
    });

    expect(getPreviewHeadTemplate('./config', { STORYBOOK_NAME: 'acme' })).toEqual(
      '<meta content="acme"><title>acme</title>'
    );
  });
});

describe('server.getPreviewBodyHtml', () => {
  it('return an empty string when .storybook/preview-body.html does NOT exist', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-body.html`]: BASE_BODY_HTML_CONTENTS,
      config: {},
    });

    expect(getPreviewBodyTemplate('./config')).toEqual(BASE_BODY_HTML_CONTENTS);
  });

  it('return the contents of the file when .storybook/preview-body.html exists', () => {
    vol.fromNestedJSON({
      [`${BASE_CORE_PKG_DIR}/assets/server/base-preview-body.html`]: BASE_BODY_HTML_CONTENTS,
      config: {
        'preview-body.html': BODY_HTML_CONTENTS,
      },
    });

    expect(getPreviewBodyTemplate('./config')).toEqual(
      BODY_HTML_CONTENTS + BASE_BODY_HTML_CONTENTS
    );
  });
});
