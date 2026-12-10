import { describe, expect, it } from 'vitest';

import type { ComponentsManifestForRenderer } from './render-components-manifest.ts';
import {
  parseReactComponentMeta,
  parseReactDocgenTypescript,
  renderComponentsManifest,
} from './render-components-manifest.ts';

type RendererComponent = ComponentsManifestForRenderer['components'][string];

const parseDocgenTypescript = (input: unknown) =>
  parseReactDocgenTypescript(input as Parameters<typeof parseReactDocgenTypescript>[0]);
const parseComponentMeta = (input: unknown) =>
  parseReactComponentMeta(input as Parameters<typeof parseReactComponentMeta>[0]);

const component = (overrides: Partial<RendererComponent> = {}): RendererComponent => ({
  id: 'component',
  name: 'Component',
  path: './Component.tsx',
  jsDocTags: {},
  stories: [],
  ...overrides,
});

describe('renderComponentsManifest deep-link anchors', () => {
  it('anchors each card by its component-map key (the components.json key), not the entry id', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        'example-button': component({ id: 'legacy-internal-id', name: 'Button' }),
      },
    });

    // Tooling deep-links `components.html#<key>` where <key> is the components.json object key,
    // so the anchor must be the map key even when the entry's own `id` differs from it.
    expect(html).toContain('id="example-button"');
    expect(html).not.toContain('id="legacy-internal-id"');
  });

  it('emits the anchor id only once for an errored component rendered in both the grid and its error group', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        'example-button': component({ id: 'example-button', name: 'Button' }),
        'broken-input': component({
          id: 'broken-input',
          name: 'Input',
          error: { name: 'TypeError', message: 'boom' },
        }),
      },
    });

    // Sanity: an errored component is duplicated into a separate error-group section, so the same
    // card is in the DOM twice — the case that would produce a duplicate id if anchored naively.
    expect(html).toContain('API error groups');

    // The deep-link anchor must stay unique: only the main-grid card carries it.
    const anchorCount = (html.match(/id="broken-input"/g) ?? []).length;
    expect(anchorCount).toBe(1);
    // The healthy component still gets its own anchor.
    expect(html).toContain('id="example-button"');
  });
});

describe('renderComponentsManifest component API panel', () => {
  it('folds out the apiDescription markdown for a component that carries no React docgen', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        'color-picker': component({
          id: 'color-picker',
          name: 'ColorPickerComponent',
          apiDescription:
            '## Inputs\n\n```\nexport type ColorPickerComponentInputs = {\n  color?: string;\n}\n```',
        }),
      },
      meta: { docgen: 'angular-component-meta', durationMs: 0 },
    });

    expect(html).toContain('API description');
    expect(html).toContain('export type ColorPickerComponentInputs');
    // Angular and Vue never set the React docgen blobs, so the props wording must not appear.
    expect(html).not.toContain('prop type');
  });

  it('reports an API error instead of an API description when extraction failed', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        broken: component({
          id: 'broken',
          name: 'Broken',
          error: { name: 'CompodocError', message: 'compodoc produced no metadata' },
        }),
      },
    });

    expect(html).toContain('API error');
    expect(html).toContain('compodoc produced no metadata');
    expect(html).not.toContain('API description');
  });

  it('states that a component has no API description rather than rendering nothing', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        bare: component({ id: 'bare', name: 'Bare' }),
      },
    });

    // Without this the "docgen found nothing" case is indistinguishable from "component binds nothing".
    expect(html).toContain('no API description');
  });

  it('surfaces components without an API description as a top-level filter', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        bare: component({ id: 'bare', name: 'Bare' }),
        documented: component({
          id: 'documented',
          name: 'Documented',
          apiDescription: '## Inputs',
        }),
      },
    });

    expect(html).toContain('1/2 without API description');
    expect(html).toContain('missing-api');
  });

  it('offers no such filter when every component describes its API', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        documented: component({ id: 'documented', apiDescription: '## Inputs' }),
        broken: component({ id: 'broken', error: { name: 'Boom', message: 'boom' } }),
      },
    });

    // An extraction failure is its own state and says what went wrong, so it must not be
    // counted as a component that merely has nothing to describe.
    expect(html).not.toContain('without API description');
  });

  it('keeps the React prop-type output untouched', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        button: component({
          id: 'button',
          name: 'Button',
          reactComponentMeta: {
            exportName: 'Button',
            filePath: '/repo/Button.tsx',
            description: '',
            props: {
              label: {
                name: 'label',
                description: 'The button label',
                required: true,
                type: { name: 'string' },
                defaultValue: null,
              },
            },
          },
        } as Partial<RendererComponent>),
      },
    });

    expect(html).toContain('1 prop type');
    expect(html).toContain('label: string');
    expect(html).not.toContain('API description');
  });

  it('renders per-prop JSDoc @example tags from reactComponentMeta in the API block', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        stack: component({
          id: 'stack',
          name: 'Stack',
          reactComponentMeta: {
            exportName: 'Stack',
            filePath: '/repo/Stack.tsx',
            description: '',
            props: {
              gap: {
                name: 'gap',
                description: 'Space between children.',
                jsDocTags: {
                  example: ['"4"', '{ initial: "2", md: "4" }'],
                  default: ['"0"'],
                },
                required: false,
                type: { name: 'string' },
                defaultValue: { value: '"0"' },
              },
            },
          },
        } as Partial<RendererComponent>),
      },
    });

    expect(html).toContain('Space between children.');
    expect(html).toContain('@example &quot;4&quot;');
    expect(html).toContain('@example { initial: &quot;2&quot;, md: &quot;4&quot; }');
    expect(html).not.toContain('@default');
  });
});

describe('renderComponentsManifest snippet warnings', () => {
  const storyWithWarning = {
    id: 'storydocs-local-component--primary',
    name: 'Primary',
    snippet: '<sb-local-component [heading]="\'Declared here\'"></sb-local-component>',
    warning:
      'LocalComponent is declared in the story file, so the snippet references it without importing it.',
  };

  it('flags a story whose snippet is an incomplete example and shows why', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        'local-component': component({ stories: [storyWithWarning] }),
      },
    });

    expect(html).toContain('incomplete example');
    expect(html).toContain('so the snippet references it without importing it');
  });

  it('surfaces incomplete snippets as a top-level filter so they can be found', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        'local-component': component({ stories: [storyWithWarning] }),
        clean: component({
          id: 'clean',
          stories: [{ id: 'clean--primary', name: 'Primary', snippet: '<sb-clean></sb-clean>' }],
        }),
      },
    });

    expect(html).toContain('1/2 incomplete snippets');
    expect(html).toContain('has-story-warning');
  });

  it('says nothing about incompleteness when no story carries a warning', () => {
    const html = renderComponentsManifest({
      v: 1,
      components: {
        clean: component({
          stories: [{ id: 'clean--primary', name: 'Primary', snippet: '<sb-clean></sb-clean>' }],
        }),
      },
    });

    expect(html).not.toContain('incomplete example');
    expect(html).not.toContain('incomplete snippets');
  });
});

describe.each([
  ['parseReactDocgenTypescript (copy)', parseDocgenTypescript],
  ['parseReactComponentMeta (copy)', parseComponentMeta],
])('%s named-alias enums (#35778)', (_parserName, parse) => {
  it('renders the full union for a named-alias enum whose raw is only the alias name', () => {
    const result = parse({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        size: {
          name: 'size',
          description: 'Visual size',
          type: {
            name: 'enum',
            raw: 'Size',
            value: [{ value: '"small"' }, { value: '"medium"' }, { value: '"large"' }],
          },
          defaultValue: null,
          required: false,
        },
      },
    });
    expect(result.props.size!.type).toBe('"small" | "medium" | "large"');
  });

  it('joins inline union members back to the exact string raw already holds', () => {
    const raw = '"primary" | "secondary" | "danger"';
    const result = parse({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        variant: {
          name: 'variant',
          description: 'The variant',
          type: {
            name: 'enum',
            raw,
            value: [{ value: '"primary"' }, { value: '"secondary"' }, { value: '"danger"' }],
          },
          defaultValue: null,
          required: false,
        },
      },
    });
    // Byte-identical to the previous `raw` output for inline unions.
    expect(result.props.variant!.type).toBe(raw);
  });

  it.each([
    { name: 'an inline union', raw: 'boolean | null', members: ['true', 'false', 'null'] },
    { name: 'a named alias', raw: 'Enabled', members: ['null', 'false', 'true'] },
  ])('spells a nullable boolean from $name as boolean | null', ({ raw, members }) => {
    const result = parse({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        active: {
          name: 'active',
          description: '',
          type: { name: 'enum', raw, value: members.map((value) => ({ value })) },
          defaultValue: null,
          required: false,
        },
      },
    });
    expect(result.props.active!.type).toBe('boolean | null');
  });

  it('keeps flat type.name for non-enum props', () => {
    const result = parse({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        label: {
          name: 'label',
          description: 'The label',
          type: { name: 'string' },
          defaultValue: null,
          required: true,
        },
        onClick: {
          name: 'onClick',
          description: 'Click handler',
          type: { name: '(event: MouseEvent) => void' },
          defaultValue: null,
          required: true,
        },
      },
    });
    expect(result.props.label!.type).toBe('string');
    expect(result.props.onClick!.type).toBe('(event: MouseEvent) => void');
  });
});
