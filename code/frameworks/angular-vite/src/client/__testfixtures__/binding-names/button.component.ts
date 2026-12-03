import { EventEmitter, Input, Output, input, model, numberAttribute, output } from '@angular/core';

export class ButtonComponent {
  label = input('Button');
  backgroundColor = input('none', { alias: 'background-color' });
  size = input.required<'small' | 'large'>({ alias: 'button-size' });
  width = input(0, {
    alias: 'max-width',
    transform: (value: string | number) => Number(value),
  });
  value = model(0, { alias: 'val' });
  pressed = output<number>({ alias: 'press' });
  @Input('aria-label') ariaLabel = '';
  @Input({ alias: 'tab-index', transform: numberAttribute }) tabIndex = 0;
  @Output('closed') close = new EventEmitter<void>();
  press = 'a plain member named like the alias of `pressed`';
}

export class TwoWayComponent {
  @Input('val') value = 0;
  @Output() valueChange = new EventEmitter<number>();
}

export class PlainComponent {
  label = input('');
  @Input() disabled = false;
}

export class BaseComponent {
  @Input('label') text = '';
}

export class InheritsComponent extends BaseComponent {}

export class ReAliasesComponent extends BaseComponent {
  @Input('caption') override text = '';
}

export class UnAliasesComponent extends BaseComponent {
  @Input() override text = '';
}

export class SelectComponent<TOption extends { id: string }, TValue = TOption['id']> {
  options = input<TOption[]>([], { alias: 'select-options' });
  selected = model<TValue>();
}
