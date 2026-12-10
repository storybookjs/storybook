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

const selectorsNamedIn = (story: string, files: Record<string, string> = {}) => {
  const { typescript, checker, sourceFile } = compileInline({
    'story.ts': story,
    'ui.ts': UI,
    ...files,
  });
  return extractTemplateScope(typescript, checker, sourceFile('story.ts')).map(
    (result) => result.entry.selector
  );
};

describe('the template scope of a story file', () => {
  it('holds what the file imports: a component, a directive, what an NgModule exports and an array lists', () => {
    expect(
      selectorsNamedIn(`import { TooltipDirective, TabsModule, TABS } from './ui.ts';`)
    ).toEqual(['[sbTooltip]', 'sb-tabs', 'sb-tab']);
    // An NgModule brings what the modules it exports export, and not what it only declares.
    expect(selectorsNamedIn(`import { UiModule } from './ui.ts';`)).toEqual([
      'sb-tabs',
      'sb-tab',
      '[sbTooltip]',
    ]);
  });

  it('holds what the file imports a default of, or in an object of module metadata', () => {
    expect(
      selectorsNamedIn(
        `
          import Tabs from './default.ts';
          import { shared } from './shared.ts';
        `,
        {
          'default.ts': `export { TabsComponent as default } from './ui.ts';`,
          'shared.ts': `
            import { TabComponent, TabInternalsComponent, TooltipDirective } from './ui.ts';
            const declarations = [TooltipDirective];
            const routes = [{ path: '', component: TabInternalsComponent }];
            export const shared = { imports: [TabComponent], ...{ declarations }, providers: [routes] };
          `,
        }
      )
    ).toEqual(['sb-tabs', '[sbTooltip]', 'sb-tab']);
  });

  it('holds what the file declares itself, exported or not', () => {
    expect(
      selectorsNamedIn(`
        import { Component } from '@angular/core';

        @Component({ selector: 'sb-story-frame', template: '' })
        export class StoryFrameComponent {}

        @Component({ selector: 'sb-story-note', template: '' })
        class StoryNoteComponent {}
      `)
    ).toEqual(['sb-story-frame', 'sb-story-note']);
  });

  it('follows a name through a barrel, an import alias and a namespace', () => {
    expect(
      selectorsNamedIn(`import { Tab as StoryTab } from './barrel.ts';`, {
        'barrel.ts': `export { TabComponent as Tab } from './ui.ts';`,
      })
    ).toEqual(['sb-tab']);
    expect(selectorsNamedIn(`import * as ui from './ui.ts';`)).toEqual([
      'sb-tab',
      'sb-tabs',
      '[sbTooltip]',
      'sb-tab-internals',
    ]);
  });

  it('holds no pipe, no service, no type and nothing a name does not resolve to', () => {
    expect(
      selectorsNamedIn(`
        import { Missing, TabsService, TitlePipe } from './ui.ts';
        import type { TabComponent } from './ui.ts';
        import { type TabsComponent } from './ui.ts';
      `)
    ).toEqual([]);
  });

  it('holds no class of a compiled library', () => {
    expect(
      selectorsNamedIn(`import { LibraryButton } from './library';`, {
        'library.d.ts': `
          import * as i0 from '@angular/core';

          export declare class LibraryButton {
            static ɵcmp: i0.ɵɵComponentDeclaration<LibraryButton, "lib-button", never, {}, {}, never, never, true, never>;
          }
        `,
      })
    ).toEqual([]);
  });
});
