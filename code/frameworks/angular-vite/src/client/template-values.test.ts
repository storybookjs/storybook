// @vitest-environment happy-dom
import '@angular/compiler';
import { Component, Directive, Input } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { templateValues } from './template-values.ts';

@Component({ selector: 'sb-button', standalone: true, template: '<ng-content />' })
class ButtonComponent {
  @Input() label = '';
  @Input() size = 'medium';
}

@Component({ selector: 'input[sbInput]', standalone: true, template: '' })
class InputComponent {
  @Input() type = 'text';
}

@Component({ selector: 'sb-card', standalone: true, template: '<ng-content />' })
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
    expect(
      templateValues(
        `<sb-button [label]="'Save'" size="large" title="Hint">Go</sb-button>\n<p [hidden]="false"> Hi </p>`,
        [ButtonComponent]
      )
    ).toEqual({
      template: `<sb-button [label]="__sbValue0" [size]="__sbValue1" title="Hint">{{ __sbValue2 }}</sb-button>\n<p [hidden]="__sbValue3"> {{ __sbValue4 }} </p>`,
      values: {
        __sbValue0: 'Save',
        __sbValue1: 'large',
        __sbValue2: 'Go',
        __sbValue3: false,
        __sbValue4: 'Hi',
      },
    });
  });

  it('gives templates that differ in their values only the same template', () => {
    const one = templateValues(`<sb-button size="small" [label]="'A'">One</sb-button>`, [
      ButtonComponent,
    ]);
    const two = templateValues(`<sb-button size="large" [label]="'B'">Two</sb-button>`, [
      ButtonComponent,
    ]);

    expect(two?.template).toBe(one?.template);
    expect(two?.values).toEqual({ __sbValue0: 'large', __sbValue1: 'B', __sbValue2: 'Two' });
    // An input as text, as a control writes it, or bound to a literal, as the snippet prints it.
    expect(templateValues(`<sb-button [size]="'large'" />`, [ButtonComponent])?.template).toBe(
      templateValues(`<sb-button size="large" />`, [ButtonComponent])?.template
    );
  });

  it('keeps as written what is code, what a selector matches, and what Angular does not bind', () => {
    const template = [
      `<button sbAction="x" tone="danger" (click)="go()">Delete &amp; close</button>`,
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
      template: template.replace('tone="danger"', '[tone]="__sbValue0"'),
      values: { __sbValue0: 'danger' },
    });
  });

  it('reads text with its whitespace collapsed, as Angular draws it', () => {
    expect(templateValues(`<p>\n  Save\n  and   close\u00a0now\n</p>`, [])).toEqual({
      template: `<p>\n  {{ __sbValue0 }}\n</p>`,
      values: { __sbValue0: 'Save and close\u00a0now' },
    });
  });

  it('reads the inputs of a directive, also those its host directives take, by their alias', () => {
    expect(
      templateValues(`<a sbBtn variant="ghost" color="warm" tone="x">Go</a>`, [ButtonDirective])
    ).toEqual({
      template: `<a sbBtn [variant]="__sbValue0" [color]="__sbValue1" tone="x">{{ __sbValue2 }}</a>`,
      values: { __sbValue0: 'ghost', __sbValue1: 'warm', __sbValue2: 'Go' },
    });
  });

  it('matches a selector with a class by the class an element is written with', () => {
    const template = `<p class="wide" sbFancy level="2"></p><p sbFancy level="3"></p>`;

    expect(templateValues(template, [WideDirective])).toEqual({
      template: `<p class="wide" sbFancy [level]="__sbValue0"></p><p sbFancy level="3"></p>`,
      values: { __sbValue0: '2' },
    });
  });

  it('keeps the attributes of a declarable it cannot match surely, or not read, as written', () => {
    const odd = [
      class Shapeless {
        static ɵdir = { selectors: 'button', inputs: { variant: 'variant' } };
      },
      class Throwing {
        static get ɵdir(): unknown {
          throw new Error('not compiled');
        }
      },
      FancyDirective,
    ];
    const template = `<button variant="ghost"></button><p class="wide" sbFancy level="2"></p>`;

    expect(templateValues(template, odd)).toEqual({ template, values: {} });
  });

  it('reads nothing of a template Angular cannot read', () => {
    expect(templateValues(`<sb-button label="`, [ButtonComponent])).toBeUndefined();
  });
});
