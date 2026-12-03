import { input } from '@angular/core';

export default class CardComponent {
  tone = input('neutral', { alias: 'kind' });
}
