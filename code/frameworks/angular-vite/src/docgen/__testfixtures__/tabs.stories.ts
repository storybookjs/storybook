import { moduleMetadata } from '@storybook/angular-vite';

import { ButtonComponent } from './button.component';
import { OutletOnlyComponent, TabComponent, TabsComponent, TooltipModule } from './tabs';

const SHARED = [TabComponent, OutletOnlyComponent];

export default {
  title: 'Tabs',
  component: TabsComponent,
  decorators: [moduleMetadata({ imports: SHARED })],
};

export const Default = {
  render: () => ({
    template: '<sb-tabs><sb-tab label="One" /></sb-tabs>',
  }),
};

export const WithButton = {
  decorators: [moduleMetadata({ imports: [TooltipModule], declarations: [ButtonComponent] })],
  render: () => ({
    template: '<sb-tabs><sb-tab label="One" /></sb-tabs><sb-button sbTooltip="Save" />',
  }),
};
