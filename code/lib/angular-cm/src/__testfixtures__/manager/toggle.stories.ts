import { NgModule } from '@angular/core';
import { moduleMetadata } from '@storybook/angular-vite';

import DefaultCardComponent from './default-export.component.ts';
import { ToggleComponent } from './toggle.component.ts';

@NgModule({ imports: [DefaultCardComponent], exports: [DefaultCardComponent] })
export class CardModule {}

export default {
  title: 'Toggle',
  decorators: [moduleMetadata({ imports: [ToggleComponent, CardModule] })],
};
