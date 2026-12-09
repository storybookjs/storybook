import { Directive, computed } from '@angular/core';
import { BrnProgressIndicator, injectBrnProgress } from '@spartan-ng/brain/progress';
import { classes } from '@spartan-ng/helm/utils';

@Directive({
  selector: '[hlmProgressIndicator],hlm-progress-indicator',
  exportAs: 'hlmProgressIndicator',
  hostDirectives: [BrnProgressIndicator],
  host: {
    'data-slot': 'progress-indicator',
    '[class.animate-indeterminate]': '_indeterminate()',
  },
})
export class HlmProgressIndicator {
  private readonly _progress = injectBrnProgress();
  protected readonly _indeterminate = computed(() => this._progress.percentage() === null);

  constructor() {
    classes(() => 'bg-primary h-full transition-all');
  }
}
