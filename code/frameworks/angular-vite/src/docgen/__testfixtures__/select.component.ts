import { Component, EventEmitter, Input, Output, input, model } from '@angular/core';

@Component({ selector: 'sb-select', template: '' })
export class SelectComponent<TOption> {
  label = input('');

  options = input<TOption[]>([], { alias: 'select-options' });

  value = model<TOption | undefined>(undefined, { alias: 'val' });

  @Input('aria-label') ariaLabel = '';

  @Output('closed') close = new EventEmitter<void>();
}
