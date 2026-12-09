import { NgZone, provideZoneChangeDetection, ɵNoopNgZone } from '@angular/core';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { expect } from 'storybook/test';

import { AsyncUpdateComponent } from './async-update.component';

const meta: Meta<AsyncUpdateComponent> = {
  component: AsyncUpdateComponent,
  decorators: [
    // Gives `tick()` its zone-based meaning, checking every non-OnPush view, without zone.js,
    // which the sandboxes do not install. It relies on overriding the framework's zoneless provider,
    // so Angular's NG0408 warning about both being provided is expected.
    applicationConfig({
      providers: [provideZoneChangeDetection(), { provide: NgZone, useClass: ɵNoopNgZone }],
    }),
  ],
};

export default meta;

type Story = StoryObj<AsyncUpdateComponent>;

// https://github.com/storybookjs/storybook/issues/37984
export const RendersAsyncUpdate: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('loaded')).toBeVisible();
  },
};
