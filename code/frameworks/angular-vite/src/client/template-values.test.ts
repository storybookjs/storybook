// @vitest-environment happy-dom
import '@angular/compiler';
import { Component, Directive, Input, NgModule, Pipe } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { templateValues } from './template-values.ts';

@Component({
  selector: 'sb-button',
  standalone: true,
  template: '<ng-content />',
})
class ButtonComponent {
  @Input() label = '';
  @Input() size = 'medium';
  @Input() only = false;
}

@Component({ selector: 'input[sbInput]', standalone: true, template: '' })
class InputComponent {
  @Input() type = 'text';
}

@Component({
  selector: 'sb-card',
  standalone: true,
  template: '<ng-content />',
})
class CardComponent {
  @Input() id = '';
  @Input() class = '';
}

@Component({
  selector: 'button[sbAction], circle[sbAction]',
  standalone: true,
  template: '<ng-content />',
})
class ActionComponent {
  @Input() tone = 'neutral';
  @Input() sbAction = '';
}

@Directive({ selector: '[sbTone]', standalone: true })
class ToneDirective {
  @Input() tone = '';
}

@Directive({
  selector: 'button[sbBtn], a[sbBtn]',
  standalone: true,
  hostDirectives: [{ directive: ToneDirective, inputs: ['tone: color'] }],
})
class ButtonDirective {
  @Input() variant = 'default';
}

@Directive({ selector: 'p.wide[sbFancy]', standalone: true })
class WideDirective {
  @Input() level = '';
}

@Directive({ selector: 'p[sbFancy]:not(.plain)', standalone: true })
class FancyDirective {
  @Input() level = '';
}

describe('templateValues', () => {
  it('reads the literals of bindings, the text between tags and the inputs a tag writes from props', () => {
    const attributes = `[label]="__sbValue0" [attr.label]="__sbValue1" [size]="__sbValue2" [attr.size]="__sbValue3"`;
    const rest = `>{{ __sbValue5 }}</sb-button>\n<p [hidden]="__sbValue6"> {{ __sbValue7 }} </p>`;

    expect(
      templateValues(
        `<sb-button [label]="'Save'" size="large" title="Hint">Go</sb-button>\n<p [hidden]="false"> Hi </p>`,
        [ButtonComponent]
      )
    ).toEqual({
      // The attribute stays as written, so the element is drawn with it.
      template: `<sb-button ${attributes.replace('[size]', 'size="large" [size]')} title="Hint" [attr.title]="__sbValue4"${rest}`,
      skeleton: `<sb-button ${attributes} [attr.title]="__sbValue4"${rest}`,
      values: {
        __sbValue0: 'Save',
        __sbValue1: null,
        __sbValue2: 'large',
        __sbValue3: 'large',
        __sbValue4: 'Hint',
        __sbValue5: 'Go',
        __sbValue6: false,
        __sbValue7: 'Hi',
      },
    });
  });

  it('gives templates that differ in their values only the same skeleton', () => {
    const one = templateValues(`<sb-button size="small" [label]="'A'">One</sb-button>`, [
      ButtonComponent,
    ]);
    const two = templateValues(`<sb-button size="large" [label]="'B'">Two</sb-button>`, [
      ButtonComponent,
    ]);

    expect(two?.skeleton).toBe(one?.skeleton);
    expect(two?.values).toEqual({
      __sbValue0: 'large',
      __sbValue1: 'large',
      __sbValue2: 'B',
      __sbValue3: null,
      __sbValue4: 'Two',
    });
    // An input as text, as a control writes it, or bound to a literal, as the snippet prints it.
    expect(templateValues(`<sb-button [size]="'large'" />`, [ButtonComponent])?.skeleton).toBe(
      templateValues(`<sb-button size="large" />`, [ButtonComponent])?.skeleton
    );
  });

  it('keeps as written what is code, what a selector matches, and what Angular does not bind', () => {
    const template = [
      `<button sbAction="x" tone="danger" (click)="go()">&nbsp;Delete</button>`,
      `<sb-button [label]="name | uppercase" [size]="size" />`,
      `@for (item of items; track item) {<i>{{ item }}</i>}`,
      `<pre>  as is </pre><div ngNonBindable>{{ raw }}</div>`,
      `<ng-template i18n>Translated</ng-template><span i18n>Translated</span>`,
      `<input sbInput type="checkbox"><sb-card id="main" class="wide" />`,
      `<svg><circle sbAction tone="x" /></svg>`,
      `<div ngPreserveWhitespaces>a   b</div><template> a  b </template>`,
    ].join('');

    const classes = [ButtonComponent, ActionComponent, InputComponent, CardComponent];
    expect(templateValues(template, classes)).toEqual({
      template: template.replace(
        'tone="danger"',
        '$& [tone]="__sbValue0" [attr.tone]="__sbValue1"'
      ),
      skeleton: template.replace('tone="danger"', '[tone]="__sbValue0" [attr.tone]="__sbValue1"'),
      values: { __sbValue0: 'danger', __sbValue1: 'danger' },
    });
  });

  it('keeps an input named as an event handler as written, which Angular binds as no attribute', () => {
    expect(templateValues(`<sb-button only="x" [only]="'y'" />`, [ButtonComponent])).toEqual({
      template: `<sb-button only="x" [only]="__sbValue0" />`,
      skeleton: `<sb-button only="x" [only]="__sbValue0" />`,
      values: { __sbValue0: 'y' },
    });
  });

  it('keeps the attribute of an input that is given as text and bound to a literal', () => {
    expect(templateValues(`<sb-button size="a" [size]="'b'" />`, [ButtonComponent])).toEqual({
      template: `<sb-button size="a" [size]="__sbValue0" [attr.size]="__sbValue1" [size]="__sbValue2" />`,
      skeleton: `<sb-button [size]="__sbValue0" [attr.size]="__sbValue1" [size]="__sbValue2" />`,
      values: { __sbValue0: 'a', __sbValue1: 'a', __sbValue2: 'b' },
    });
  });

  it('gives a container, which has no attributes, the input only', () => {
    expect(templateValues(`<ng-container sbTone tone="x" />`, [ToneDirective])).toEqual({
      template: `<ng-container sbTone tone="x" [tone]="__sbValue0" />`,
      skeleton: `<ng-container sbTone [tone]="__sbValue0" />`,
      values: { __sbValue0: 'x' },
    });
  });

  it("reads an element's own attributes, but not those Angular merges, matches or does not bind", () => {
    const template = `<input placeholder="Name" aria-label="Name" type="text" class="big" style="color: red" onclick="go()" animate.leave="fade" [attr.lang]="'en'" />`;

    expect(templateValues(template, [])).toEqual({
      template: template
        .replace('placeholder="Name"', '$& [attr.placeholder]="__sbValue0"')
        .replace('aria-label="Name"', '$& [attr.aria-label]="__sbValue1"')
        .replace(`"'en'"`, '"__sbValue2"'),
      skeleton: template
        .replace('placeholder="Name"', '[attr.placeholder]="__sbValue0"')
        .replace('aria-label="Name"', '[attr.aria-label]="__sbValue1"')
        .replace(`"'en'"`, '"__sbValue2"'),
      values: { __sbValue0: 'Name', __sbValue1: 'Name', __sbValue2: 'en' },
    });
  });

  it('reads the declarables an NgModule exports, whose inputs are no attributes of the element', () => {
    @NgModule({ imports: [ToneDirective], exports: [ToneDirective] })
    class ToneModule {}

    expect(templateValues(`<p sbTone tone="warm" title="Hint"></p>`, [ToneModule])).toMatchObject({
      skeleton: `<p sbTone [tone]="__sbValue0" [attr.tone]="__sbValue1" [attr.title]="__sbValue2"></p>`,
    });
  });

  it('reads text with the characters its references stand for, but not one at an edge', () => {
    const template = `<p>Billing &amp; Subscription</p><p>&nbsp;Hi</p><p>a&ngsp;b</p><p>&#32;Hi</p>`;

    expect(templateValues(template, [])).toEqual({
      template: template.replace('Billing &amp; Subscription', '{{ __sbValue0 }}'),
      skeleton: template.replace('Billing &amp; Subscription', '{{ __sbValue0 }}'),
      values: { __sbValue0: 'Billing & Subscription' },
    });
  });

  it('reads text with its whitespace collapsed, as Angular draws it', () => {
    expect(templateValues(`<p>\n  Save\n  and   close\u00a0now\n</p>`, [])).toEqual({
      template: `<p>\n  {{ __sbValue0 }}\n</p>`,
      skeleton: `<p>\n  {{ __sbValue0 }}\n</p>`,
      values: { __sbValue0: 'Save and close\u00a0now' },
    });
  });

  it('reads the inputs of a directive, also those its host directives take, by their alias', () => {
    expect(
      templateValues(`<a sbBtn variant="ghost" color="warm" tone="x">Go</a>`, [ButtonDirective])
    ).toMatchObject({
      skeleton: `<a sbBtn [variant]="__sbValue0" [attr.variant]="__sbValue1" [color]="__sbValue2" [attr.color]="__sbValue3" [attr.tone]="__sbValue4">{{ __sbValue5 }}</a>`,
      values: {
        __sbValue0: 'ghost',
        __sbValue1: 'ghost',
        __sbValue2: 'warm',
        __sbValue3: 'warm',
        __sbValue4: 'x',
        __sbValue5: 'Go',
      },
    });
  });

  it('matches a selector with a class by the class an element is written with', () => {
    const template = `<p class="wide" sbFancy level="2"></p><p sbFancy level="3"></p>`;

    expect(templateValues(template, [WideDirective])).toMatchObject({
      skeleton: `<p class="wide" sbFancy [level]="__sbValue0" [attr.level]="__sbValue1"></p><p sbFancy [attr.level]="__sbValue2"></p>`,
      values: { __sbValue0: '2', __sbValue1: '2', __sbValue2: '3' },
    });
  });

  it.each([
    [
      'a list of selectors of another shape',
      class Shapeless {
        static ɵdir = { selectors: 'button', inputs: { variant: 'variant' } };
      },
    ],
    [
      'a definition that throws',
      class Throwing {
        static get ɵdir(): unknown {
          throw new Error('not compiled');
        }
      },
    ],
    [
      'an NgModule whose exports cannot be read',
      class Unread {
        static get ɵmod(): unknown {
          throw new Error('not compiled');
        }
      },
    ],
  ])('keeps every attribute as written beside %s, whose inputs it cannot know', (_, odd) => {
    const template = `<button variant="ghost" title="Hint"></button>`;

    expect(templateValues(template, [odd])).toEqual({
      template,
      skeleton: template,
      values: {},
    });
  });

  it("keeps an element's own attributes as written beside a component whose projection cannot be read", () => {
    class Unprojected {
      static ɵcmp = {
        selectors: [['button']],
        inputs: { variant: 'variant' },
        get ngContentSelectors(): unknown {
          throw new Error('not compiled');
        },
      };
    }

    expect(
      templateValues(`<button variant="ghost" title="Hint"></button>`, [Unprojected])?.skeleton
    ).toBe(`<button [variant]="__sbValue0" [attr.variant]="__sbValue1" title="Hint"></button>`);
  });

  it('matches a selector with a :not as Angular does', () => {
    const template = `<p sbFancy level="2"></p><p class="plain" sbFancy level="3"></p>`;

    expect(templateValues(template, [FancyDirective])?.skeleton).toBe(
      `<p sbFancy [level]="__sbValue0" [attr.level]="__sbValue1"></p><p class="plain" sbFancy [attr.level]="__sbValue2"></p>`
    );
  });

  it('keeps as written what a :not names, and matches by the tag it names', () => {
    @Directive({
      selector: '[sbQuiet]:not([tone=quiet]):not(span)',
      standalone: true,
    })
    class QuietDirective {
      @Input() level = '';
    }
    const template = `<p sbQuiet level="1" tone="loud"></p><span sbQuiet level="2"></span>`;

    expect(templateValues(template, [QuietDirective])?.skeleton).toBe(
      `<p sbQuiet [level]="__sbValue0" [attr.level]="__sbValue1" tone="loud"></p><span sbQuiet [attr.level]="__sbValue2"></span>`
    );
  });

  it('matches a selector of :nots only on every other element', () => {
    @Directive({ selector: ':not(span)', standalone: true })
    class EverywhereDirective {
      @Input() hue = '';
    }

    expect(
      templateValues(`<p hue="red"></p><span hue="blue"></span>`, [EverywhereDirective])?.skeleton
    ).toBe(
      `<p [hue]="__sbValue0" [attr.hue]="__sbValue1"></p><span [attr.hue]="__sbValue2"></span>`
    );
  });

  it('keeps as written an input that another selector names in a :not, or a parent projects by', () => {
    @Directive({ selector: 'sb-button:not([size=large])', standalone: true })
    class SmallDirective {}
    @Component({
      selector: 'sb-slots',
      standalone: true,
      template: '<ng-content select="[label=start]" /><ng-content />',
    })
    class SlotsComponent {}
    const template = `<sb-button size="large"></sb-button><sb-slots><sb-button label="start" /></sb-slots>`;

    expect(
      templateValues(template, [ButtonComponent, SmallDirective, SlotsComponent])?.skeleton
    ).toBe(template);
  });

  it("keeps an animation's trigger as written, which takes no expression", () => {
    const template = `<p @fade=""></p><p [@fade]="'open'"></p>`;

    expect(templateValues(template, [])).toEqual({ template, skeleton: template, values: {} });
  });

  it('keeps as written what Angular checks or refuses, binds already, or projects content by', () => {
    @Component({
      selector: 'sb-slots',
      standalone: true,
      template: '<ng-content select="[slot=start]" /><ng-content />',
    })
    class SlotsComponent {}
    const template = [
      `<a href="/home" title="Home">Home</a><iframe src="/embed" allow="autoplay"></iframe>`,
      `<p lang="en" [attr.lang]="lang"></p><sb-slots><i slot="start" ngProjectAs="x"></i></sb-slots>`,
      `<ng-container role="none" /><svg><use xlink:href="#a" /></svg><p i18n-title title="Hi"></p>`,
    ].join('');

    expect(templateValues(template, [SlotsComponent])?.skeleton).toBe(
      template
        .replace('title="Home"', '[attr.title]="__sbValue0"')
        .replace('>Home<', '>{{ __sbValue1 }}<')
    );
  });

  it('reads the attributes of an element that keeps its text as written, but not the text', () => {
    expect(templateValues(`<textarea placeholder="Note">  as is </textarea>`, [])?.skeleton).toBe(
      `<textarea [attr.placeholder]="__sbValue0">  as is </textarea>`
    );
  });

  it('knows a pipe, which matches no element', () => {
    @Pipe({ name: 'shout', standalone: true })
    class ShoutPipe {
      transform = (value: string) => value;
    }

    expect(templateValues(`<p title="Hint"></p>`, [ShoutPipe])?.skeleton).toBe(
      `<p [attr.title]="__sbValue0"></p>`
    );
  });

  it('reads nothing of a template Angular cannot read', () => {
    expect(templateValues(`<sb-button label="`, [ButtonComponent])).toBeUndefined();
  });
});
