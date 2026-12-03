import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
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

  ngOnInit(): void {
    setTimeout(() => {
      this.text = 'loaded';
      this.applicationRef.tick();
    }, 100);
  }
}
