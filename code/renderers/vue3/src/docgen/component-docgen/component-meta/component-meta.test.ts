import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  TypeMeta,
  createChecker,
  createCheckerByJson,
  type ComponentMeta,
  type ComponentMetaChecker,
} from 'vue-component-meta';

import { CHECKER_OPTIONS, collectComponentMetaSources } from './component-meta.ts';
import { fillVolarMetaGaps } from './fill-meta-gaps.ts';

const metaWithoutSlots = (): ComponentMeta =>
  ({
    type: TypeMeta.Unknown,
    props: [],
    events: [],
    slots: [],
    exposed: [],
  }) as unknown as ComponentMeta;

const fixturePath = (name: string) =>
  fileURLToPath(new URL(`./__testfixtures__/${name}`, import.meta.url));

// Without a program only the template pass runs, so the slot merge is exercised on its own.
const checkerWithoutProgram = {
  getProgram: () => undefined,
} as unknown as ComponentMetaChecker;

const templateSlotsOf = (fixture: string) => {
  const meta = metaWithoutSlots();
  const filename = fixturePath(fixture);
  fillVolarMetaGaps(ts, checkerWithoutProgram, filename, readFileSync(filename, 'utf-8'), [
    { name: 'default', meta },
  ]);
  return meta.slots;
};

describe('fillVolarMetaGaps template slots', () => {
  it('should fold a dynamic outlet with a literal fallback to that fallback name', () => {
    expect(templateSlotsOf('dynamic-slot-fallback.vue')).toEqual([
      expect.objectContaining({ name: 'default', type: '{}', schema: '{}' }),
    ]);
  });

  it('should drop a dynamic outlet whose name cannot be resolved', () => {
    expect(templateSlotsOf('dynamic-slot-bare.vue')).toEqual([]);
  });

  it('should pass static slot names through unchanged, bindings included', () => {
    expect(templateSlotsOf('static-slots.vue')).toEqual([
      expect.objectContaining({ name: 'item-row', type: '{ item: unknown }' }),
      expect.objectContaining({ name: 'default', type: '{}' }),
    ]);
  });

  it('should fold a dynamic outlet onto its static sibling without duplicating it', () => {
    expect(templateSlotsOf('static-and-folded-slot.vue').map((slot) => slot.name)).toEqual([
      'header',
    ]);
  });

  it('should keep a static slot name when its v-bind spread happens to carry a "name" key', () => {
    expect(templateSlotsOf('static-slot-name-bind-spread.vue')).toEqual([
      expect.objectContaining({
        name: 'header',
        type: '{ name: unknown; item: unknown }',
      }),
    ]);
  });

  it('should read the @slot description and @binding types from the preceding comment', () => {
    expect(templateSlotsOf('slot-comment-bindings.vue')).toEqual([
      expect.objectContaining({
        name: 'item',
        description: 'Renders one entry.',
        type: '{ entry: { label: string }; index: unknown }',
      }),
    ]);
  });

  it('should read the slots of a pug template', () => {
    expect(templateSlotsOf('slots-pug.vue')).toEqual([
      expect.objectContaining({ name: 'header', description: 'Rendered above the content.' }),
      expect.objectContaining({ name: 'item', type: '{ entry: unknown }' }),
    ]);
  });

  it('should read the slots of a template loaded through src', () => {
    expect(templateSlotsOf('slots-template-src.vue')).toEqual([
      expect.objectContaining({ name: 'default', description: 'The main content area.' }),
    ]);
  });

  it.each(['slots-unsupported-template.vue', 'slots-missing-template-src.vue'])(
    'should report no template slots when the template cannot be read (%s)',
    (fixture) => {
      expect(templateSlotsOf(fixture)).toEqual([]);
    }
  );
});

describe('collectComponentMetaSources events', () => {
  const fixtureChecker = () =>
    createCheckerByJson(fixturePath(''), { include: ['*.vue', '*.ts'] }, CHECKER_OPTIONS);

  it('should read event descriptions through tsconfig path aliases', async () => {
    const checker = createChecker(fixturePath('aliased-types/tsconfig.json'), CHECKER_OPTIONS);

    const [source] = await collectComponentMetaSources(
      checker,
      fixturePath('aliased-types/aliased-emits.vue')
    );

    expect(source?.events).toEqual([
      expect.objectContaining({
        name: 'save',
        description: 'Fired when the value is saved.',
      }),
    ]);
  });

  it.each(['aliased-sfc-type.vue', 'relative-sfc-type.vue'])(
    'should read event descriptions from a type declared in a .vue file (%s)',
    async (fixture) => {
      const checker = createChecker(fixturePath('aliased-types/tsconfig.json'), CHECKER_OPTIONS);

      const [source] = await collectComponentMetaSources(
        checker,
        fixturePath(`aliased-types/${fixture}`)
      );

      expect(source?.events).toEqual([
        expect.objectContaining({
          name: 'close',
          description: 'Fired when the panel closes.',
        }),
      ]);
      expect(source?.slots.map((slot) => slot.name)).toEqual(['footer']);
    }
  );

  it('should restore Options API array emits and drop their leaked handler props', async () => {
    const [source] = await collectComponentMetaSources(
      fixtureChecker(),
      fixturePath('options-array-emits.vue')
    );

    expect(source?.events.map((event) => event.name)).toEqual(['stepped']);
    expect(source?.props.map((prop) => prop.name)).not.toContain('onStepped');
  });

  it('should document Options API object emits and hide the ones tagged @ignore', async () => {
    const [source] = await collectComponentMetaSources(
      fixtureChecker(),
      fixturePath('options-object-emits.vue')
    );

    expect(source?.events).toEqual([
      expect.objectContaining({
        name: 'submit',
        description: 'Fired with the submitted value.',
      }),
    ]);
  });

  it('should restore emits inherited through extends and mixins, with $emit JSDoc', async () => {
    const [source] = await collectComponentMetaSources(
      fixtureChecker(),
      fixturePath('options-inherited-emits.vue')
    );

    expect(source?.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'saved', description: 'Fired once the value is stored.' }),
        expect.objectContaining({ name: 'based' }),
        expect.objectContaining({ name: 'close' }),
      ])
    );
    for (const propName of ['onSaved', 'onBased', 'onClose']) {
      expect(source?.props.map((prop) => prop.name)).not.toContain(propName);
    }
  });

  it('should not turn a non-component export with an emits-like argument into a component', async () => {
    const sources = await collectComponentMetaSources(
      fixtureChecker(),
      fixturePath('non-component-export.ts')
    );

    expect(sources.flatMap((source) => source.events)).toEqual([]);
  });

  it('should read event descriptions next to props typed from a .vue file', async () => {
    const checker = createChecker(fixturePath('aliased-types/tsconfig.json'), CHECKER_OPTIONS);

    const [source] = await collectComponentMetaSources(
      checker,
      fixturePath('aliased-types/mixed-type-sources.vue')
    );

    expect(source?.events).toEqual([
      expect.objectContaining({ name: 'save', description: 'Fired when the value is saved.' }),
    ]);
    expect(source?.props).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'title', description: 'Panel title.' }),
      ])
    );
  });

  it('should keep $emit JSDoc to its own component and ignore unrelated emit calls', async () => {
    const sources = await collectComponentMetaSources(
      fixtureChecker(),
      fixturePath('two-components.ts')
    );

    expect(
      sources.map((source) => [
        source.exportName,
        source.events.map((event) => [event.name, event.description]),
      ])
    ).toEqual([
      ['First', [['change', 'First changed.']]],
      ['Second', [['change', '']]],
    ]);
  });
});
