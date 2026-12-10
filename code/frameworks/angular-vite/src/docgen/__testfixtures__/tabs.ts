// Fixture: what a story file brings into its templates through `moduleMetadata`.
import { Component, Directive, EventEmitter, Input, NgModule, Output, input } from '@angular/core';

export type TabsVariant = 'line' | 'pill';

/** One tab of a tab list. */
@Component({ selector: 'sb-tab', template: '<ng-content />' })
export class TabComponent {
  /** The text on the tab. */
  @Input({ required: true }) label!: string;

  /** Emits when the tab is closed. */
  @Output() closed = new EventEmitter<string>();

  /** @internal */
  @Input() tabIndex = 0;

  select() {}
}

/** A list of tabs. */
@Component({ selector: 'sb-tabs', template: '<ng-content />' })
export class TabsComponent {
  /** How the tabs are drawn. */
  variant = input<TabsVariant>('line');
}

@Directive({ selector: '[sbTooltip]' })
export class TooltipDirective {
  @Input() sbTooltip = '';
}

@Component({ template: '' })
export class OutletOnlyComponent {}

@NgModule({ imports: [TooltipDirective], exports: [TooltipDirective] })
export class TooltipModule {}
