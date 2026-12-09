// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ArgsStoryFn, RenderContext, StoryContext } from 'storybook/internal/types';

import {
  Component,
  ErrorHandler,
  HostAttributeToken,
  Input,
  Pipe,
  provideBrowserGlobalErrorListeners,
  inject,
  ɵresetJitOptions,
} from '@angular/core';

import { renderToCanvas } from './render.ts';
import { renderFromCode } from './renderFromCode.ts';
import { DocsRenderer } from './renderer/DocsRenderer.ts';
import { RendererFactory } from './renderer/RendererFactory.ts';
import type { AngularRenderer } from './types.ts';

@Component({ selector: 'sb-badge', template: '{{ label }}' })
class BadgeComponent {
  @Input() label = '';
}

// Reads the attribute it is created with, as a directive can.
@Component({ selector: 'sb-tag', template: '{{ created }}:{{ label }}' })
class TagComponent {
  @Input() label = '';
  created = inject(new HostAttributeToken('label'), { optional: true });
}

@Pipe({ name: 'shout' })
class ShoutPipe {
  transform = (value: string) => value.toUpperCase();
}

const context = {} as StoryContext<AngularRenderer>;
const fileRender: ArgsStoryFn<AngularRenderer> = (args) => ({
  props: { ...args, items: ['a', 'b'] },
  moduleMetadata: { imports: [BadgeComponent, ShoutPipe] },
  template: '<sb-badge label="file"></sb-badge>',
});

const typed = (code: string, scope = {}, onError = vi.fn()) =>
  renderFromCode(code, {
    scope,
    render: fileRender,
    onError,
  }) as ArgsStoryFn<AngularRenderer>;

const errorHandlerOf = (story: AngularRenderer['storyResult']) =>
  story.applicationConfig?.providers?.find(
    (provider) => (provider as { provide?: unknown }).provide === ErrorHandler
  ) as { useValue: ErrorHandler };

let root: HTMLElement;
const draw = async (story: AngularRenderer['storyResult']) => {
  const renderer = await new RendererFactory().getRendererInstance(root);
  await renderer.render({
    storyFnAngular: story,
    forced: false,
    targetDOMNode: root,
    storyId: 'typed-story',
  });
};

beforeEach(() => {
  document.body.innerHTML = '<div id="storybook-root"></div>';
  root = document.getElementById('storybook-root')!;
  vi.stubGlobal('STORYBOOK_ANGULAR_OPTIONS', { zoneless: false });
});

afterEach(() => {
  ɵresetJitOptions();
});

describe('renderFromCode', () => {
  it('draws the typed template with what the render of the file returns around it', async () => {
    const render = typed('@for (item of items; track item) {<sb-badge [label]="label + item" />}');

    await draw(render({ label: 'x' }, context));

    expect(root.textContent).toBe('xaxb');
  });

  it("draws the story's own render again after typed code, also one without a template", async () => {
    const own: ArgsStoryFn<AngularRenderer> = (args) => ({
      props: args,
      moduleMetadata: { imports: [BadgeComponent] },
    });
    const drawStory = (render: ArgsStoryFn<AngularRenderer>) =>
      renderToCanvas(
        {
          storyFn: () => render({ label: 'own' }, context),
          showMain: () => {},
          forceRemount: false,
          storyContext: {
            component: BadgeComponent,
            id: 'typed-story',
            originalStoryFn: render,
          },
        } as unknown as RenderContext<AngularRenderer>,
        root
      );

    await drawStory(own);
    expect(root.textContent).toBe('own');
    await drawStory(
      renderFromCode('<sb-badge label="typed" />', {
        scope: {},
        render: own,
        onError: vi.fn(),
      }) as ArgsStoryFn<AngularRenderer>
    );
    expect(root.textContent).toBe('typed');
    await drawStory(own);
    expect(root.textContent).toBe('own');
  });

  it('draws an edit of a value of typed code into the running app, and a new structure afresh', async () => {
    const own: ArgsStoryFn<AngularRenderer> = (args) => ({
      props: args,
      moduleMetadata: { imports: [BadgeComponent] },
    });
    const drawCode = (code: string) => {
      const render = renderFromCode(code, {
        scope: {},
        render: own,
        onError: vi.fn(),
      });
      return renderToCanvas(
        {
          storyFn: () => (render as ArgsStoryFn<AngularRenderer>)({}, context),
          showMain: () => {},
          forceRemount: false,
          storyContext: {
            component: BadgeComponent,
            id: 'typed-story',
            originalStoryFn: render,
          },
        } as unknown as RenderContext<AngularRenderer>,
        root
      );
    };

    await drawCode('<sb-badge label="one" />');
    const drawn = root.querySelector('sb-badge');
    await drawCode('<sb-badge label="two" />');

    expect(root.textContent).toBe('two');
    expect(root.querySelector('sb-badge')).toBe(drawn);

    await drawCode('<sb-badge label="two" /><i>!</i>');

    expect(root.textContent).toBe('two!');
    expect(root.querySelector('sb-badge')).not.toBe(drawn);
  });

  it("draws an edit of an element's own attribute, or of text with a character reference, into the running app", async () => {
    const own: ArgsStoryFn<AngularRenderer> = (args) => ({ props: args });
    const drawCode = (code: string) => {
      const render = renderFromCode(code, {
        scope: {},
        render: own,
        onError: vi.fn(),
      });
      return renderToCanvas(
        {
          storyFn: () => (render as ArgsStoryFn<AngularRenderer>)({}, context),
          showMain: () => {},
          forceRemount: false,
          storyContext: { id: 'typed-story', originalStoryFn: render },
        } as unknown as RenderContext<AngularRenderer>,
        root
      );
    };

    await drawCode('<input placeholder="Name" /><p>Billing &amp; Plans</p>');
    const drawn = root.querySelector('input');
    expect(drawn?.getAttribute('placeholder')).toBe('Name');

    await drawCode('<input placeholder="Email" /><p>Billing &amp; Subscription</p>');
    expect(root.querySelector('input')).toBe(drawn);
    expect(drawn?.getAttribute('placeholder')).toBe('Email');
    expect(root.querySelector('p')?.textContent).toBe('Billing & Subscription');
  });

  it('draws an edit of an attribute a CommonModule directive matches by', async () => {
    const own: ArgsStoryFn<AngularRenderer> = (args) => ({ props: args });
    const drawCode = (code: string) => {
      const render = renderFromCode(code, {
        scope: {},
        render: own,
        onError: vi.fn(),
      });
      return renderToCanvas(
        {
          storyFn: () => (render as ArgsStoryFn<AngularRenderer>)({}, context),
          showMain: () => {},
          forceRemount: false,
          storyContext: { id: 'typed-story', originalStoryFn: render },
        } as unknown as RenderContext<AngularRenderer>,
        root
      );
    };

    await drawCode('<p ngClass="big">Hi</p>');
    expect(root.querySelector('p')?.className).toBe('big');

    await drawCode('<p ngClass="small">Hi</p>');
    expect(root.querySelector('p')?.className).toBe('small');
  });

  it("keeps what a reader did to the story's props through an edit of a value, and takes a new arg", async () => {
    const own: ArgsStoryFn<AngularRenderer> = (args) => ({
      props: { ...args, open: false, items: ['a'], since: new Date(0) },
    });
    const drawCode = (code: string, args = { label: 'one' }) => {
      const render = renderFromCode(code, {
        scope: {},
        render: own,
        onError: vi.fn(),
      });
      return renderToCanvas(
        {
          storyFn: () => (render as ArgsStoryFn<AngularRenderer>)(args, context),
          showMain: () => {},
          forceRemount: false,
          storyContext: { id: 'typed-story', originalStoryFn: render, args },
        } as unknown as RenderContext<AngularRenderer>,
        root
      );
    };
    const template = (text: string) =>
      `<p (click)="open = !open; items.push('b'); since.setTime(1)">{{ open }} {{ items.length }} {{ since.getTime() }} {{ label }}</p><i>${text}</i>`;

    await drawCode(template('Hi'));
    root.querySelector('p')!.click();
    // What Angular draws once the click is handled.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await drawCode(template('Hi'));
    expect(root.textContent).toBe('true 2 1 oneHi');

    await drawCode(template('Bye'));
    expect(root.textContent).toBe('true 2 1 oneBye');

    await drawCode(template('Bye'), { label: 'two' });
    expect(root.textContent).toBe('false 1 0 twoBye');
  });

  it('gives a kept app all props when the same code draws again with other globals', async () => {
    const own: ArgsStoryFn<AngularRenderer> = (args, { globals }) => ({
      props: { ...args, theme: globals.theme },
    });
    const render = renderFromCode('<p>{{ theme }}</p><i>Hi</i>', {
      scope: {},
      render: own,
      onError: vi.fn(),
    }) as ArgsStoryFn<AngularRenderer>;
    const args = {};
    const draw = (theme: string) =>
      renderToCanvas(
        {
          storyFn: () => render(args, { ...context, globals: { theme } }),
          showMain: () => {},
          forceRemount: false,
          storyContext: {
            id: 'typed-story',
            originalStoryFn: render,
            args,
            globals: { theme },
          },
        } as unknown as RenderContext<AngularRenderer>,
        root
      );

    await draw('light');
    await draw('dark');
    expect(root.textContent).toBe('darkHi');

    // An edit and a change of globals in one draw.
    const edited = renderFromCode('<p>{{ theme }}</p><i>Bye</i>', {
      scope: {},
      render: own,
      onError: vi.fn(),
    }) as ArgsStoryFn<AngularRenderer>;
    await renderToCanvas(
      {
        storyFn: () => edited(args, { ...context, globals: { theme: 'light' } }),
        showMain: () => {},
        forceRemount: false,
        storyContext: {
          id: 'typed-story',
          originalStoryFn: edited,
          args,
          globals: { theme: 'light' },
        },
      } as unknown as RenderContext<AngularRenderer>,
      root
    );
    expect(root.textContent).toBe('lightBye');
  });

  it('keeps on the element an attribute that gives an input, as the file draws it', async () => {
    const own: ArgsStoryFn<AngularRenderer> = (args) => ({
      props: args,
      moduleMetadata: { imports: [TagComponent] },
    });
    const drawCode = (code: string) => {
      const render = renderFromCode(code, {
        scope: {},
        render: own,
        onError: vi.fn(),
      });
      return renderToCanvas(
        {
          storyFn: () => (render as ArgsStoryFn<AngularRenderer>)({}, context),
          showMain: () => {},
          forceRemount: false,
          storyContext: {
            component: TagComponent,
            id: 'typed-story',
            originalStoryFn: render,
          },
        } as unknown as RenderContext<AngularRenderer>,
        root
      );
    };

    await drawCode('<sb-tag label="one" />');
    const drawn = root.querySelector('sb-tag');
    expect(drawn?.getAttribute('label')).toBe('one');
    expect(root.textContent).toBe('one:one');

    // An edit of the value draws into the running app, also from the one form to the other.
    await drawCode(`<sb-tag [label]="'two'" />`);
    expect(root.querySelector('sb-tag')).toBe(drawn);
    expect(drawn?.hasAttribute('label')).toBe(false);
    expect(root.textContent).toBe('one:two');

    await drawCode('<sb-tag label="three" />');
    expect(root.querySelector('sb-tag')).toBe(drawn);
    expect(drawn?.getAttribute('label')).toBe('three');

    // Drawn afresh, the element is created with the attribute its code gives it, also where the
    // app is gone and the skeleton is the same.
    await drawCode('<sb-tag label="three" /><i></i>');
    expect(root.querySelector('sb-tag')).not.toBe(drawn);
    expect(root.textContent).toBe('three:three');
    await DocsRenderer.resetApplications();
    await drawCode('<sb-tag label="four" /><i></i>');
    expect(root.textContent).toBe('four:four');
  });

  it("draws a story's own template as written", async () => {
    await renderToCanvas(
      {
        storyFn: () => fileRender({}, context),
        showMain: () => {},
        forceRemount: false,
        storyContext: {
          component: BadgeComponent,
          id: 'own-story',
          originalStoryFn: fileRender,
        },
      } as unknown as RenderContext<AngularRenderer>,
      root
    );

    // Its attribute is not made a binding, so the element still has it.
    expect(root.querySelector('sb-badge')?.getAttribute('label')).toBe('file');
  });

  it('gives the template the values of the story file that it names', async () => {
    const render = typed('<sb-badge [label]="greeting | shout" />', {
      greeting: 'hi',
      unnamed: 'not given',
    });

    const story = render({}, context);
    await draw(story);

    expect(root.textContent).toBe('HI');
    expect(story.props).not.toHaveProperty('unnamed');
  });

  it('lets an arg of the story stand before a value of its file by the same name', () => {
    const story = typed('{{ label }}', { label: 'file' })({ label: 'arg' }, context);

    expect(story.props?.label).toBe('arg');
  });

  it.each([
    ['<div><span></div>', 'Unexpected closing tag "div".', '1:12'],
    ['<sb-badge\n  [label]="label +" />', 'Parser Error: Unexpected end of expression', '2:12'],
    ['@if (label) {', 'Unclosed block "if"', '1:1'],
  ])(
    'throws a SyntaxError at the place of a template that does not parse: %s',
    (code, said, at) => {
      expect(() => typed(code)).toThrow(SyntaxError);
      expect(() => typed(code)).toThrow(said);
      expect(() => typed(code)).toThrow(`(${at})`);
      expect(() => typed(code)).toThrow(
        expect.objectContaining({ codeLine: Number(at.split(':')[0]) })
      );
    }
  );

  it('hands what its ErrorHandler gets before the template is drawn to onError, and logs it', () => {
    const onError = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const story = typed('{{ label }}', {}, onError)({}, context);
    const error = new Error('NG0302');

    errorHandlerOf(story).useValue.handleError(error);

    expect(onError).toHaveBeenCalledWith(error);
    expect(console.error).toHaveBeenCalledWith('ERROR', error);
  });

  it('leaves what is thrown once the template is drawn to Angular, also from the rest of the page', async () => {
    const onError = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const render = typed('<sb-badge [label]="label" />', {}, onError);
    const story = render({ label: 'drawn' }, context);
    story.applicationConfig?.providers?.push(provideBrowserGlobalErrorListeners());

    await draw(story);
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('elsewhere') }));

    expect(root.textContent).toBe('drawn');
    expect(onError).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith('ERROR', new Error('elsewhere'));
  });
});
