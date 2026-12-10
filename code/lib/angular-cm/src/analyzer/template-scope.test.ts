import { describe, expect, it } from 'vitest';

import { extractTemplateScope } from '../extract-component.ts';
import { compileInline } from './__testutils__/inline-source.ts';

const UI = `
  import { Component, Directive, Injectable, NgModule, Pipe } from '@angular/core';

  @Component({ selector: 'sb-tab', template: '' })
  export class TabComponent {}

  @Component({ selector: 'sb-tabs', template: '' })
  export class TabsComponent {}

  @Directive({ selector: '[sbTooltip]' })
  export class TooltipDirective {}

  @Component({ selector: 'sb-tab-internals', template: '' })
  export class TabInternalsComponent {}

  @Pipe({ name: 'sbTitle' })
  export class TitlePipe {}

  @Injectable()
  export class TabsService {}

  @NgModule({
    declarations: [TabInternalsComponent],
    imports: [TabsComponent, TabComponent],
    exports: [TabsComponent, TabComponent],
  })
  export class TabsModule {}

  const exports = [TabsModule, TooltipDirective];

  @NgModule({ exports })
  export class UiModule {}

  export const TABS = [TabsComponent, TabComponent] as const;
`;

// Storybook's package does not resolve here, as in a project whose types the analyzer cannot reach.
const selectorsNamedIn = (story: string, files: Record<string, string> = {}) => {
  const { typescript, checker, sourceFile } = compileInline({
    'story.ts': `import { moduleMetadata } from '@storybook/angular-vite';\n${story}`,
    'ui.ts': UI,
    ...files,
  });
  return extractTemplateScope(typescript, checker, sourceFile('story.ts')).map(
    (result) => result.entry.selector
  );
};

describe('the template scope of a story file', () => {
  it('holds a component and a directive that its module metadata imports or declares', () => {
    expect(
      selectorsNamedIn(`
        import { TabComponent, TooltipDirective } from './ui.ts';

        export default {
          decorators: [moduleMetadata({ imports: [TabComponent], declarations: [TooltipDirective] })],
        };
      `)
    ).toEqual(['sb-tab', '[sbTooltip]']);
  });

  it('holds what the module metadata of every story imports', () => {
    expect(
      selectorsNamedIn(`
        import { TabComponent, TooltipDirective } from './ui.ts';

        export default { decorators: [moduleMetadata({ imports: [TabComponent] })] };

        export const WithTooltip = {
          decorators: [moduleMetadata({ imports: [TooltipDirective] })],
        };
      `)
    ).toEqual(['sb-tab', '[sbTooltip]']);
  });

  it('holds what an NgModule exports, through the modules it exports, and not what it only declares', () => {
    expect(
      selectorsNamedIn(`
        import { UiModule } from './ui.ts';

        export default { decorators: [moduleMetadata({ imports: [UiModule] })] };
      `)
    ).toEqual(['sb-tabs', 'sb-tab', '[sbTooltip]']);
  });

  it('holds the elements of an array, behind a name or spread into another', () => {
    expect(
      selectorsNamedIn(`
        import { TABS, TooltipDirective } from './ui.ts';

        const imports = [...TABS, TooltipDirective];

        export default { decorators: [moduleMetadata({ imports })] };
      `)
    ).toEqual(['sb-tabs', 'sb-tab', '[sbTooltip]']);
  });

  it('holds what the file declares itself, exported or not', () => {
    expect(
      selectorsNamedIn(`
        import { Component } from '@angular/core';

        @Component({ selector: 'sb-story-frame', template: '' })
        export class StoryFrameComponent {}

        @Component({ selector: 'sb-story-note', template: '' })
        class StoryNoteComponent {}

        export default {
          decorators: [moduleMetadata({ declarations: [StoryFrameComponent, StoryNoteComponent] })],
        };
      `)
    ).toEqual(['sb-story-frame', 'sb-story-note']);
  });

  it('holds a class once, however many names lead to it', () => {
    expect(
      selectorsNamedIn(`
        import { TabComponent, TabsModule, TABS } from './ui.ts';

        export default {
          decorators: [moduleMetadata({ imports: [TabComponent, TabsModule, TABS] })],
        };
      `)
    ).toEqual(['sb-tab', 'sb-tabs']);
  });

  it('follows a name through a barrel, an import alias and a namespace', () => {
    expect(
      selectorsNamedIn(
        `
          import { Tab as StoryTab } from './barrel.ts';
          import * as ui from './ui.ts';

          export default {
            decorators: [moduleMetadata({ imports: [StoryTab, ui.TooltipDirective] })],
          };
        `,
        { 'barrel.ts': `export { TabComponent as Tab } from './ui.ts';` }
      )
    ).toEqual(['sb-tab', '[sbTooltip]']);
  });

  it('reads module metadata that is kept in a constant, and a decorator that is', () => {
    expect(
      selectorsNamedIn(`
        import { TabComponent, TooltipDirective } from './ui.ts';

        const metadata = { imports: [TabComponent] };
        const withTooltip = moduleMetadata({ imports: [TooltipDirective] });

        export default { decorators: [moduleMetadata(metadata), withTooltip] };
      `)
    ).toEqual(['[sbTooltip]', 'sb-tab']);
  });

  it('holds what the module metadata that a story function returns declares', () => {
    expect(
      selectorsNamedIn(`
        import { TabComponent } from './ui.ts';

        export const Legacy = () => ({
          template: '<sb-tab />',
          moduleMetadata: { declarations: [TabComponent] },
        });
      `)
    ).toEqual(['sb-tab']);
  });

  it('reads module metadata that a story function returns under its own name', () => {
    expect(
      selectorsNamedIn(`
        import { TabComponent } from './ui.ts';

        export const Legacy = () => {
          const moduleMetadata = { imports: [TabComponent] };
          return { template: '<sb-tab />', moduleMetadata };
        };
      `)
    ).toEqual(['sb-tab']);
  });

  it('reads the module metadata that another spreads into its own', () => {
    expect(
      selectorsNamedIn(`
        import { TabComponent, TooltipDirective } from './ui.ts';

        const shared = { imports: [TabComponent] };

        export default {
          decorators: [moduleMetadata({ ...shared, declarations: [TooltipDirective] })],
        };
      `)
    ).toEqual(['sb-tab', '[sbTooltip]']);
  });

  it('reads module metadata of a call through a namespace', () => {
    expect(
      selectorsNamedIn(`
        import * as storybook from '@storybook/angular-vite';
        import { TabComponent } from './ui.ts';

        export default { decorators: [storybook.moduleMetadata({ imports: [TabComponent] })] };
      `)
    ).toEqual(['sb-tab']);
  });

  it('holds no pipe, no service and nothing a name does not resolve to', () => {
    expect(
      selectorsNamedIn(`
        import { Missing, TabsService, TitlePipe } from './ui.ts';

        export default {
          decorators: [moduleMetadata({ imports: [TitlePipe, Missing], providers: [TabsService] })],
        };
      `)
    ).toEqual([]);
  });

  it('holds no class of a compiled library', () => {
    expect(
      selectorsNamedIn(
        `
          import { LibraryButton } from './library';

          export default { decorators: [moduleMetadata({ imports: [LibraryButton] })] };
        `,
        {
          'library.d.ts': `
            import * as i0 from '@angular/core';

            export declare class LibraryButton {
              static ɵcmp: i0.ɵɵComponentDeclaration<LibraryButton, "lib-button", never, {}, {}, never, never, true, never>;
            }
          `,
        }
      )
    ).toEqual([]);
  });
});
