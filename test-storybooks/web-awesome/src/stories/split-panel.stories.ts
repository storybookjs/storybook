import preview from '../../.storybook/preview';

/**
 * Split panels display two adjacent panels separated by a draggable divider, letting users resize each side to
 * suit their workflow.
 */
const meta = preview.meta({
  title: 'Components/Split Panel',
  component: 'wa-split-panel',
});

export const Default = meta.story(() => `
<wa-split-panel>
  <div slot="start" class="split-demo">Start</div>
  <div slot="end" class="split-demo">End</div>
</wa-split-panel>

<style>
  .split-demo {
    height: 200px;
    background: var(--wa-color-surface-lowered);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
</style>
`);

/**
 * Set the `position` attribute to change the divider's starting position, given as a percentage of the available space (`50` by default). To set it in pixels instead, use the `position-in-pixels` attribute.
 */
export const InitialPosition = meta.story(() => `
<wa-split-panel position="75">
  <div slot="start" class="split-demo">Start</div>
  <div slot="end" class="split-demo">End</div>
</wa-split-panel>
`);

export const InitialPosition2 = meta.story(() => `
<wa-split-panel position-in-pixels="150">
  <div slot="start" class="split-demo">Start</div>
  <div slot="end" class="split-demo">End</div>
</wa-split-panel>
`);

/**
 * Set the `orientation` attribute to `vertical` and provide a height to render the split panel in a vertical orientation where the start and end panels are stacked.
 */
export const Orientation = meta.story(() => `
<wa-split-panel orientation="vertical" style="height: 400px">
  <div slot="start" class="split-demo" style="height: 100%">Start</div>
  <div slot="end" class="split-demo" style="height: 100%">End</div>
</wa-split-panel>
`);

/**
 * To snap panels at specific positions while dragging, add the `snap` attribute with one or more space-separated values. Values must be in pixels or percentages. For example, to snap the panel at `100px` and `50%`, use `snap="100px 50%"`. You can also customize how close the divider must be before snapping with the `snap-threshold` attribute.
 */
export const Snapping = meta.story(() => `
<div class="split-panel-snapping">
  <wa-split-panel snap="100px 50%">
    <div slot="start" class="split-demo">Start</div>
    <div slot="end" class="split-demo">End</div>
  </wa-split-panel>

  <div class="split-panel-snapping-dots"></div>
</div>

<style>
  .split-panel-snapping {
    position: relative;
  }

  .split-panel-snapping-dots::before,
  .split-panel-snapping-dots::after {
    content: '';
    position: absolute;
    bottom: -12px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--wa-color-neutral-fill-loud);
    transform: translateX(-3px);
  }

  .split-panel-snapping-dots::before {
    left: 100px;
  }

  .split-panel-snapping-dots::after {
    left: 50%;
  }
</style>
`);

/** Add the `disabled` attribute to prevent the divider from being repositioned. */
export const Disabled = meta.story(() => `
<wa-split-panel disabled>
  <div slot="start" class="split-demo">Start</div>
  <div slot="end" class="split-demo">End</div>
</wa-split-panel>
`);

/**
 * By default, both panels will grow or shrink proportionally when the host element is resized. If a primary panel is designated, it will maintain its size and the secondary panel will grow or shrink to fit the remaining space. You can set the primary panel to `start` or `end` using the `primary` attribute.
 *
 * Try resizing the example below with each option and notice how the panels respond.
 */
export const PrimaryPanel = meta.story(() => `
<div class="split-panel-primary">
  <wa-split-panel>
    <div slot="start" class="split-demo">Start</div>
    <div slot="end" class="split-demo">End</div>
  </wa-split-panel>

  <wa-divider></wa-divider>

  <wa-select label="Primary Panel" style="max-width: 200px">
    <wa-option value="" selected>None</wa-option>
    <wa-option value="start">Start</wa-option>
    <wa-option value="end">End</wa-option>
  </wa-select>
</div>

<script type="module">
  const container = document.querySelector('.split-panel-primary');
  const splitPanel = container.querySelector('wa-split-panel');
  const select = container.querySelector('wa-select');

  select.addEventListener('change', () => (splitPanel.primary = select.value));
</script>
`);

/**
 * To set a minimum or maximum size of the primary panel, use the `--min` and `--max` custom properties. Since the secondary panel is flexible, size constraints can only be applied to the primary panel. If no primary panel is designated, these constraints will be applied to the `start` panel.
 *
 * This examples demonstrates how you can ensure both panels are at least 150px using `--min`, `--max`, and the `calc()` function.
 */
export const MinMax = meta.story(() => `
<wa-split-panel style="--min: 150px; --max: calc(100% - 150px)">
  <div slot="start" class="split-demo">Start</div>
  <div slot="end" class="split-demo">End</div>
</wa-split-panel>
`);

/** Create complex layouts that can be repositioned independently by nesting split panels. */
export const NestedSplitPanels = meta.story(() => `
<wa-split-panel>
  <div slot="start" class="split-demo" style="height: 400px">Start</div>
  <div slot="end">
    <wa-split-panel orientation="vertical" style="height: 400px">
      <div slot="start" class="split-demo" style="height: 100%">Top</div>
      <div slot="end" class="split-demo" style="height: 100%">Bottom</div>
    </wa-split-panel>
  </div>
</wa-split-panel>
`);

/**
 * You can target the `divider` part to apply CSS properties to the divider. To add a custom handle, slot an icon into the `divider` slot. When customizing the divider, make sure to think about focus styles for keyboard users.
 */
export const CustomizingTheDivider = meta.story(() => `
<wa-split-panel style="--divider-width: 20px">
  <wa-icon slot="divider" name="grip-vertical" variant="solid"></wa-icon>
  <div slot="start" class="split-demo">Start</div>
  <div slot="end" class="split-demo">End</div>
</wa-split-panel>
`);

/**
 * Here's a more elaborate example that changes the divider's color and width and adds a styled handle.
 */
export const CustomizingTheDivider2 = meta.story(() => `
<div class="split-panel-divider">
  <wa-split-panel>
    <wa-icon slot="divider" name="grip-vertical" variant="solid"></wa-icon>
    <div slot="start" class="split-demo">Start</div>
    <div slot="end" class="split-demo">End</div>
  </wa-split-panel>
</div>

<style>
  .split-panel-divider wa-split-panel {
    --divider-width: 4px;
  }

  .split-panel-divider wa-split-panel::part(divider) {
    background-color: var(--wa-color-red-50);
  }

  .split-panel-divider wa-icon {
    position: absolute;
    border-radius: var(--wa-border-radius-l);
    background: var(--wa-color-red-50);
    color: white;
    padding: 0.5rem 0.25rem;
  }

  .split-panel-divider wa-split-panel::part(divider):focus-visible {
    background-color: var(--wa-color-blue-50);
  }

  .split-panel-divider wa-split-panel:focus-within wa-icon {
    background-color: var(--wa-color-blue-50);
    color: white;
  }
</style>
`);
