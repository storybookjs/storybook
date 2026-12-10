// @vitest-environment happy-dom
import '@angular/compiler';
import { Component, Directive, Input, NgModule } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { templateValues } from './template-values.ts';

@Component({
  selector: 'sb-button',
  standalone: true,
  template: '<header><ng-content select="[slot=start]" /></header><ng-content />',
})
class ButtonComponent {
  @Input() label = '';
  @Input() size = 'medium';
  @Input() only = false;
  @Input() id = '';
  @Input() class = '';
  @Input() style = '';
  @Input() slot = '';
}

@Component({ selector: 'button[sbAction], circle[sbAction]', standalone: true, template: '' })
class ActionComponent {
  @Input() tone = 'neutral';
  @Input() sbAction = '';
  @Input() disabled = false;
}

@Directive({ selector: '[sbTone]', standalone: true })
class ToneDirective {
  @Input() tone = '';
  @Input() class = '';
}

@Directive({
  selector: 'a[sbBtn]',
  standalone: true,
  hostDirectives: [{ directive: ToneDirective, inputs: ['tone: color'] }],
})
class ButtonDirective {
  @Input() variant = 'default';
}

// Whether the template is drawn as written, with each `from` written as `to`.
const draws = (template: string, classes: unknown[], edits: [from: string, to: string][]) =>
  templateValues(template, classes)?.template ===
  edits.reduce((drawn, [from, to]) => drawn.replace(from, to), template);

describe('templateValues', () => {
  it('reads text and the literals of bindings, as Angular reads them', () => {
    const template = `<p [hidden]="false" [class.on]="true">\n  Save &amp;   close&nbsp;</p><b>a&ngsp;b</b> <i>x</i>`;

    expect(templateValues(template, [])).toEqual({
      template: `<p [hidden]="__sbValue0" [class.on]="__sbValue1">{{ __sbValue2 }}</p><b>{{ __sbValue3 }}</b> <i>{{ __sbValue4 }}</i>`,
      skeleton: `<p [hidden]="__sbValue0" [class.on]="__sbValue1">{{ __sbValue2 }}</p><b>{{ __sbValue3 }}</b> <i>{{ __sbValue4 }}</i>`,
      values: {
        __sbValue0: false,
        __sbValue1: true,
        __sbValue2: ' Save & close ',
        __sbValue3: 'a b',
        __sbValue4: 'x',
      },
    });
  });

  it('keeps as written what is code, and text Angular does not bind or translates', () => {
    const template = [
      `<p [title]="name | uppercase" (click)="go()" @fade="" [@fade]="'open'">{{ name }}</p>`,
      `@for (item of items; track item) {<i>{{ item }}</i>}`,
      `<pre> as is </pre><textarea> as is </textarea><template> as is </template>`,
      `<div ngNonBindable>raw</div>`,
      `<ng-template i18n>Translated</ng-template><span i18n>Translated</span>`,
    ].join('');

    expect(templateValues(template, [])).toEqual({ template, skeleton: template, values: {} });
  });

  it('reads an attribute that gives an input, and keeps it written beside its binding', () => {
    expect(
      templateValues(`<sb-button size="large" [label]="'Save'" title="Hint" />`, [ButtonComponent])
    ).toEqual({
      template: `<sb-button size="large" [size]="__sbValue0" [attr.size]="__sbValue1" [label]="__sbValue2" [attr.label]="__sbValue3" title="Hint" />`,
      skeleton: `<sb-button [size]="__sbValue0" [attr.size]="__sbValue1" [label]="__sbValue2" [attr.label]="__sbValue3" title="Hint" />`,
      values: { __sbValue0: 'large', __sbValue1: 'large', __sbValue2: 'Save', __sbValue3: null },
    });
    // Given both ways, the input keeps the attribute it is given as text.
    expect(templateValues(`<sb-button size="a" [size]="'b'" />`, [ButtonComponent])?.template).toBe(
      `<sb-button size="a" [size]="__sbValue0" [attr.size]="__sbValue1" [size]="__sbValue2" />`
    );
  });

  it('gives templates that differ in their values only, also in the form of an input, one skeleton', () => {
    const skeleton = (template: string) => templateValues(template, [ButtonComponent])?.skeleton;

    expect(skeleton(`<sb-button size="small">One</sb-button>`)).toBe(
      skeleton(`<sb-button [size]="'large'">Two</sb-button>`)
    );
  });

  it('keeps as written an input that names a property of the element, Angular binds to it too, or as no attribute', () => {
    const template = `<sb-button id="main" class="wide" style="x" only="x" size="a" i18n-size /><button sbAction disabled></button><ng-container sbTone tone="x" class="a" />`;

    expect(
      templateValues(template, [ButtonComponent, ActionComponent, ToneDirective])?.template
    ).toBe(
      // A container has no attributes.
      template.replace('tone="x"', '$& [tone]="__sbValue0"')
    );
  });

  it('keeps as written an input that a selector or a projection names', () => {
    @Directive({ selector: 'sb-button:not([size=large])', standalone: true })
    class SmallDirective {}

    const template = `<button sbAction="x" tone="danger"></button><sb-button size="large" /><sb-button><sb-button slot="start" /></sb-button>`;
    expect(
      draws(
        template,
        [ActionComponent, ButtonComponent, SmallDirective],
        [['tone="danger"', '$& [tone]="__sbValue0" [attr.tone]="__sbValue1"']]
      )
    ).toBe(true);
  });

  it('matches selectors as Angular does: by tag, class and :not, and the inputs of host directives', () => {
    @Directive({ selector: 'p.wide[sbFancy]:not(.plain)', standalone: true })
    class FancyDirective {
      @Input() level = '';
    }
    @Directive({ selector: ':not(span)', standalone: true })
    class EverywhereDirective {
      @Input() hue = '';
    }

    const template = `<p class="wide" sbFancy level="1"></p><p class="wide plain" sbFancy level="2"></p><span hue="x"></span><b hue="y"></b><svg><circle sbAction tone="x" /></svg><a sbBtn color="warm"></a>`;
    expect(
      draws(
        template,
        [FancyDirective, EverywhereDirective, ActionComponent, ButtonDirective],
        [
          ['level="1"', '$& [level]="__sbValue0" [attr.level]="__sbValue1"'],
          ['hue="y"', '$& [hue]="__sbValue2" [attr.hue]="__sbValue3"'],
          ['tone="x"', '$& [tone]="__sbValue4" [attr.tone]="__sbValue5"'],
          ['color="warm"', '$& [color]="__sbValue6" [attr.color]="__sbValue7"'],
        ]
      )
    ).toBe(true);
  });

  it('reads what an NgModule exports, also of forRoot(), and nothing of a class it cannot read', () => {
    @NgModule({ imports: [ToneDirective], exports: [ToneDirective] })
    class ToneModule {}
    class Throwing {
      static get ɵdir(): unknown {
        throw new Error('not compiled');
      }
    }

    const template = `<p sbTone tone="warm"></p>`;
    const read = template.replace('tone="warm"', '$& [tone]="__sbValue0" [attr.tone]="__sbValue1"');
    expect(templateValues(template, [ToneModule])?.template).toBe(read);
    expect(templateValues(template, [{ ngModule: ToneModule, providers: [] }])?.template).toBe(
      read
    );
    expect(templateValues(template, [Throwing])?.template).toBe(template);
  });

  it('reads nothing of a template Angular cannot read', () => {
    expect(templateValues(`<sb-button label="`, [ButtonComponent])).toBeUndefined();
  });
});
