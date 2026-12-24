import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type OnInit,
  inject,
} from '@angular/core';

@Component({
  selector: 'storybook-async-update',
  template: `<p>{{ text }}</p>`,
  // Angular 22 defaults to OnPush; `Eager` is missing from Angular 21.0.
  changeDetection: ChangeDetectionStrategy.Default,
})
export class AsyncUpdateComponent implements OnInit {
  text = 'loading';

  private applicationRef = inject(ApplicationRef);

  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const timeout = setTimeout(() => {
      this.text = 'loaded';
      this.applicationRef.tick();
    }, 100);
    this.destroyRef.onDestroy(() => clearTimeout(timeout));
  }
}
