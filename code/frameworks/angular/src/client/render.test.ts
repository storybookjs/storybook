// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  Component,
  ENVIRONMENT_INITIALIZER,
  Input,
  type OnDestroy,
  ɵresetJitOptions,
} from '@angular/core';
import type { RenderContext } from 'storybook/internal/types';

import { renderToCanvas } from './render.ts';
import type { AngularRenderer, StoryFnAngularReturnType } from './types.ts';

const destroyed = vi.fn();

@Component({ selector: 'foo', template: '🦊{{ label }}' })
class FooComponent implements OnDestroy {
  @Input() label = '';

  ngOnDestroy() {
    destroyed();
  }
}

const createDocsElement = (storyId: string) => {
  const element = document.createElement('div');
  element.id = `story--${storyId}-inner`;
  document.getElementById('storybook-docs')!.appendChild(element);
  return element;
};

const renderInDocs = async (
  storyId: string,
  element = createDocsElement(storyId),
  forceRemount = true,
  story: StoryFnAngularReturnType = { props: {} }
) => {
  const teardown = await renderToCanvas(
    {
      showMain: () => {},
      forceRemount,
      storyFn: () => story,
      storyContext: { id: storyId, component: FooComponent, unmappedArgs: {} },
    } as unknown as RenderContext<AngularRenderer>,
    element
  );

  return { element, teardown };
};

beforeEach(() => {
  destroyed.mockClear();
  vi.stubGlobal('STORYBOOK_ANGULAR_OPTIONS', { experimentalZoneless: false });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  document.body.innerHTML = '<div id="storybook-root"></div><div id="storybook-docs"></div>';
});

afterEach(() => {
  // Angular refuses to change `preserveWhitespaces` once it has been set.
  ɵresetJitOptions();
});

describe('renderToCanvas in docs', () => {
  it('keeps inline stories on the page when the docs page re-renders', async () => {
    const one = await renderInDocs('foo--one');
    const two = await renderInDocs('foo--two');

    await renderInDocs('foo--one', one.element, false);
    await renderInDocs('foo--two', two.element, false);

    expect(one.element.textContent).toBe('🦊');
    expect(two.element.textContent).toBe('🦊');
  });

  it('destroys only the story that is torn down', async () => {
    const one = await renderInDocs('foo--one');
    const two = await renderInDocs('foo--two');

    await one.teardown?.();

    expect(destroyed).toHaveBeenCalledOnce();
    expect(one.element.textContent).toBe('');
    expect(two.element.textContent).toBe('🦊');
  });

  it('keeps the story that replaced the torn down one in the same element', async () => {
    const one = await renderInDocs('foo--one');
    const two = await renderInDocs('foo--two', one.element);

    await one.teardown?.();
    expect(two.element.textContent).toBe('🦊');

    await two.teardown?.();
    expect(two.element.textContent).toBe('');
  });

  describe('when a story re-renders', () => {
    const provider = { provide: 'locale', useValue: 'en' };
    const story = (label: string, providers = [provider]): StoryFnAngularReturnType => ({
      props: { label },
      applicationConfig: { providers: [...providers] },
    });

    it('updates the props without destroying the component', async () => {
      const { element } = await renderInDocs('foo--one', undefined, true, story('en'));

      const { teardown } = await renderInDocs('foo--one', element, false, story('es'));

      expect(element.textContent).toBe('🦊es');
      expect(destroyed).not.toHaveBeenCalled();

      await teardown?.();
      expect(destroyed).toHaveBeenCalledOnce();
    });

    it('resets a prop that is gone', async () => {
      const template = `<foo [label]="label ?? 'default'"></foo>`;
      const { element } = await renderInDocs('foo--one', undefined, true, {
        template,
        props: { label: 'es' },
      });

      await renderInDocs('foo--one', element, false, { template, props: {} });

      expect(element.textContent).toBe('🦊default');
    });

    it('starts a new application for a new provider', async () => {
      const { element } = await renderInDocs('foo--one', undefined, true, story('en'));

      await renderInDocs('foo--one', element, false, story('es', [{ ...provider }]));

      expect(element.textContent).toBe('🦊es');
      expect(destroyed).toHaveBeenCalledOnce();
    });

    it('updates every embed of the same story', async () => {
      const one = await renderInDocs('foo--one', undefined, true, story('en'));
      const two = await renderInDocs('foo--one', undefined, true, story('en'));

      await renderInDocs('foo--one', one.element, false, story('es'));
      await renderInDocs('foo--one', two.element, false, story('es'));

      expect(one.element.textContent).toBe('🦊es');
      expect(two.element.textContent).toBe('🦊es');
    });

    it('starts the application when it failed to start before', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const element = createDocsElement('foo--one');
      let fails = true;
      const providers = [
        {
          provide: ENVIRONMENT_INITIALIZER,
          multi: true,
          useValue: () => {
            if (fails) {
              throw new Error('bootstrap failed');
            }
          },
        },
      ];
      const failing: StoryFnAngularReturnType = { props: {}, applicationConfig: { providers } };
      const error = await renderInDocs('foo--one', element, true, failing).catch((e) => e.message);
      expect(error).toBe('bootstrap failed');

      fails = false;
      await renderInDocs('foo--one', element, false, failing);

      expect(element.textContent).toBe('🦊');
    });
  });
});
