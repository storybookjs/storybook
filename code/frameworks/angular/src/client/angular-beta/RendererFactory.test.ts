// @vitest-environment happy-dom

import { vi, assert, describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  ApplicationRef,
  Component,
  EnvironmentInjector,
  Input,
  inject,
  ɵresetJitOptions,
} from '@angular/core';
import { platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { CanvasRenderer } from './CanvasRenderer.ts';
import { RendererFactory } from './RendererFactory.ts';
import { DocsRenderer } from './DocsRenderer.ts';

vi.mock('@angular/platform-browser-dynamic');

declare const document: Document;
describe('RendererFactory', () => {
  let rendererFactory: RendererFactory;
  let rootTargetDOMNode: HTMLElement;
  let rootDocstargetDOMNode: HTMLElement;

  beforeEach(async () => {
    rendererFactory = new RendererFactory();
    document.body.innerHTML =
      '<div id="storybook-root"></div><div id="root-docs"><div id="story-in-docs"></div></div>' +
      '<div id="storybook-docs"></div>';
    const root = global.document.getElementById('storybook-root');
    assert(root);
    rootTargetDOMNode = root;
    const docsRoot = global.document.getElementById('root-docs');
    assert(docsRoot);
    rootDocstargetDOMNode = docsRoot;
    (platformBrowserDynamic as any).mockImplementation(platformBrowserDynamicTesting);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    // @ts-expect-error Ignore
    globalThis.STORYBOOK_ANGULAR_OPTIONS = { experimentalZoneless: false };
  });

  afterEach(() => {
    vi.clearAllMocks();

    // Necessary to avoid this error "Provided value for `preserveWhitespaces` can not be changed once it has been set." :
    // Source: https://github.com/angular/angular/commit/e342ffd855ffeb8af7067b42307ffa320d82177e#diff-92b125e532cc22977b46a91f068d6d7ea81fd61b772842a4a0212f1cfd875be6R28
    ɵresetJitOptions();
  });

  describe('CanvasRenderer', () => {
    it('should get CanvasRenderer instance', async () => {
      const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);
      expect(render).toBeInstanceOf(CanvasRenderer);
    });

    it('should render my-story for story template', async () => {
      const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);
      await render.render({
        storyFnAngular: {
          template: '🦊',
          props: {},
        },
        forced: false,
        targetDOMNode: rootTargetDOMNode,
        storyId: 'my-story',
      });
      expect(document.body.querySelector('#storybook-root')?.children[0].innerHTML).toBe('🦊');
    });

    it('should render my-story for story component', async () => {
      @Component({ selector: 'foo', template: '🦊' })
      class FooComponent {}

      const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);
      await render.render({
        storyFnAngular: {
          props: {},
        },
        forced: false,
        component: FooComponent,
        targetDOMNode: rootTargetDOMNode,
        storyId: 'my-story',
      });

      expect(document.body.querySelector('#storybook-root')?.children[0].innerHTML).toBe(
        '<foo>🦊</foo><!--container-->'
      );
    });

    it('keeps mutable component inputs separate from story args across updates and resets', async () => {
      type Config = { items: string[] };
      const receivedConfigs: Config[] = [];

      @Component({ selector: 'foo', template: '{{ label }}: {{ items }}' })
      class FooComponent {
        @Input() label = '';
        items = '';

        @Input()
        set config(value: Config) {
          receivedConfigs.push(value);
          value.items.push('internal');
          this.items = value.items.join(', ');
        }
      }

      const initialArgs = { label: 'Initial', config: { items: ['original'] } };
      const renderer = await rendererFactory.getRendererInstance(rootTargetDOMNode);
      const renderArgs = (args: typeof initialArgs, forced = true) =>
        renderer.render({
          storyId: 'my-story',
          storyArgs: args,
          storyFnAngular: { props: { ...args } },
          targetDOMNode: rootTargetDOMNode,
          component: FooComponent,
          forced,
        });

      await renderArgs(initialArgs, false);
      expect(rootTargetDOMNode.textContent).toBe('Initial: original, internal');
      expect(initialArgs.config).toEqual({ items: ['original'] });

      await renderArgs({ ...initialArgs, label: 'Changed' });
      expect(rootTargetDOMNode.textContent).toBe('Changed: original, internal');
      expect(receivedConfigs).toHaveLength(1);

      const editedArgs = { ...initialArgs, config: { items: ['edited'] } };
      await renderArgs(editedArgs);
      expect(rootTargetDOMNode.textContent).toBe('Initial: edited, internal');
      expect(editedArgs.config).toEqual({ items: ['edited'] });

      await renderArgs(initialArgs);
      expect(rootTargetDOMNode.textContent).toBe('Initial: original, internal');
      expect(receivedConfigs).toHaveLength(3);
      expect(receivedConfigs[2]).not.toBe(receivedConfigs[0]);

      await renderArgs(initialArgs);
      expect(rootTargetDOMNode.textContent).toBe('Initial: original, internal');
      expect(receivedConfigs).toHaveLength(3);
      expect(initialArgs.config).toEqual({ items: ['original'] });
    });

    it('should handle circular reference in moduleMetadata', async () => {
      class Thing {
        token: Thing;

        constructor() {
          this.token = this;
        }
      }
      const token = new Thing();

      const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);

      await render.render({
        storyFnAngular: {
          template: '🦊',
          props: {},
          moduleMetadata: { providers: [{ provide: 'foo', useValue: token }] },
        },
        forced: false,
        targetDOMNode: rootTargetDOMNode,
        storyId: 'my-story',
      });

      expect(document.body.querySelector('#storybook-root')?.children[0].innerHTML).toBe('🦊');
    });

    it('should destroy the root components before the application injector', async () => {
      const injectorReadsOnDestroy: unknown[] = [];

      @Component({ selector: 'foo', template: '🦊' })
      class FooComponent {
        private injector = inject(EnvironmentInjector);

        ngOnDestroy() {
          // Teardown paths like CDK overlay removal read from the injector.
          injectorReadsOnDestroy.push(this.injector.get(ApplicationRef));
        }
      }

      const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);
      await render.render({
        storyFnAngular: { props: {} },
        forced: false,
        component: FooComponent,
        targetDOMNode: rootTargetDOMNode,
        storyId: 'first-story',
      });

      await render.render({
        storyFnAngular: { template: '🐼', props: {} },
        forced: false,
        targetDOMNode: rootTargetDOMNode,
        storyId: 'second-story',
      });

      expect(injectorReadsOnDestroy).toEqual([expect.any(ApplicationRef)]);
      expect(document.body.querySelector('first-story')).toBeNull();
      expect(document.body.getElementsByTagName('second-story')[0].innerHTML).toBe('🐼');
    });

    describe('when forced=true', () => {
      beforeEach(async () => {
        // Init first render
        const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);
        await render.render({
          storyFnAngular: {
            template: '{{ logo }}: {{ name }}',
            props: {
              logo: '🦊',
              name: 'Fox',
            },
          },
          forced: true,
          targetDOMNode: rootTargetDOMNode,
          storyId: 'my-story',
        });
      });

      it('should be rendered a first time', async () => {
        expect(document.body.querySelector('#storybook-root')?.children[0].innerHTML).toBe(
          '🦊: Fox'
        );
      });

      it('should not be re-rendered when only props change', async () => {
        // only props change
        const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);
        await render.render({
          storyFnAngular: {
            props: {
              logo: '👾',
            },
          },
          forced: true,
          targetDOMNode: rootTargetDOMNode,
          storyId: 'my-story',
        });

        expect(document.body.querySelector('#storybook-root')?.children[0].innerHTML).toBe(
          '👾: Fox'
        );
      });

      it('should be re-rendered when template change', async () => {
        const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);
        await render.render({
          storyFnAngular: {
            template: '{{ beer }}',
            props: {
              beer: '🍺',
            },
          },
          forced: true,
          targetDOMNode: rootTargetDOMNode,
          storyId: 'my-story',
        });

        expect(document.body.querySelector('#storybook-root')?.children[0].innerHTML).toBe('🍺');
      });
    });
  });

  describe('DocsRenderer', () => {
    describe('when canvas render is done before', () => {
      beforeEach(async () => {
        // Init first Canvas render
        const render = await rendererFactory.getRendererInstance(rootTargetDOMNode);
        await render.render({
          storyFnAngular: {
            template: 'Canvas 🖼',
          },
          forced: true,
          targetDOMNode: rootTargetDOMNode,
          storyId: 'my-story',
        });
      });

      it('should reset root HTML', async () => {
        rootTargetDOMNode.appendChild(global.document.createElement('👾'));

        expect(rootTargetDOMNode.innerHTML).toContain('Canvas 🖼');
        await rendererFactory.getRendererInstance(rootDocstargetDOMNode);
        expect(rootTargetDOMNode.innerHTML).toBe('');
      });
    });

    it('should get DocsRenderer instance', async () => {
      const render = await rendererFactory.getRendererInstance(rootDocstargetDOMNode);
      expect(render).toBeInstanceOf(DocsRenderer);
    });

    describe('when multiple story for the same component', () => {
      it('should render both stories', async () => {
        @Component({ selector: 'foo', template: '🦊' })
        class FooComponent {}

        const docsRoot = global.document.getElementById('storybook-docs');
        assert(docsRoot);
        const render = await rendererFactory.getRendererInstance(docsRoot);

        const targetDOMNode1 = global.document.createElement('div');
        targetDOMNode1.id = 'story-1';
        docsRoot.appendChild(targetDOMNode1);
        await render.render({
          storyFnAngular: {
            props: {},
          },
          forced: false,
          component: FooComponent,
          targetDOMNode: targetDOMNode1,
          storyId: 'story-1',
        });

        const targetDOMNode2 = global.document.createElement('div');
        targetDOMNode2.id = 'story-1';
        docsRoot.appendChild(targetDOMNode2);
        await render.render({
          storyFnAngular: {
            props: {},
          },
          forced: false,
          component: FooComponent,
          targetDOMNode: targetDOMNode2,
          storyId: 'story-1',
        });

        expect(global.document.querySelectorAll('#story-1 > story-1')[0].innerHTML).toBe(
          '<foo>🦊</foo><!--container-->'
        );
        expect(global.document.querySelectorAll('#story-1 > story-1')[1].innerHTML).toBe(
          '<foo>🦊</foo><!--container-->'
        );
      });
    });

    describe('when bootstrapping multiple stories in parallel', () => {
      it('should render both stories', async () => {
        @Component({ selector: 'foo', template: '🦊' })
        class FooComponent {}

        const docsRoot = global.document.getElementById('storybook-docs');
        assert(docsRoot);
        const render = await rendererFactory.getRendererInstance(docsRoot);

        const targetDOMNode1 = global.document.createElement('div');
        targetDOMNode1.id = 'story-1';
        docsRoot.appendChild(targetDOMNode1);

        const targetDOMNode2 = global.document.createElement('div');
        targetDOMNode2.id = 'story-2';
        docsRoot.appendChild(targetDOMNode2);

        await Promise.all([
          render.render({
            storyFnAngular: {},
            forced: false,
            component: FooComponent,
            targetDOMNode: targetDOMNode1,
            storyId: 'story-1',
          }),
          render.render({
            storyFnAngular: {},
            forced: false,
            component: FooComponent,
            targetDOMNode: targetDOMNode2,
            storyId: 'story-2',
          }),
        ]);

        expect(global.document.querySelector('#story-1 > story-1')?.innerHTML).toBe(
          '<foo>🦊</foo><!--container-->'
        );
        expect(global.document.querySelector('#story-2 > story-2')?.innerHTML).toBe(
          '<foo>🦊</foo><!--container-->'
        );
      });
    });
  });
});
