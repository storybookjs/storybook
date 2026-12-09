import preview from '../../.storybook/preview';

/**
 * Dividers visually separate or group adjacent elements with a horizontal or vertical line. Use them to
 * establish rhythm and hierarchy within menus, toolbars, and layouts.
 */
const meta = preview.meta({
  title: 'Components/Divider',
  component: 'wa-divider',
});

export const Default = meta.story(() => `
<wa-divider></wa-divider>
`);

/** Use the `--width` custom property to change the width of the divider. */
export const Width = meta.story(() => `
<wa-divider style="--width: 4px"></wa-divider>
`);

/** Use the `--color` custom property to change the color of the divider. */
export const Color = meta.story(() => `
<wa-divider style="--color: var(--wa-color-brand-fill-loud)"></wa-divider>
`);

/**
 * Use the `--spacing` custom property to change the amount of space between the divider and its neighboring elements.
 */
export const Spacing = meta.story(() => `
<div class="wa-text-center">
  Above
  <wa-divider style="--spacing: 2rem"></wa-divider>
  Below
</div>
`);

/**
 * The default orientation for dividers is `horizontal`. Set the `orientation` attribute to `vertical` to draw a vertical divider. The divider will span the full height of its [Flexbox](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Flexbox) or [CSS Grid](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/grid) container.
 *
 * > **Info:** If your container isn't Flexbox or CSS Grid, you may need to set an explicit height for the divider.
 */
export const Orientation = meta.story(() => `
<div style="display: flex; align-items: center">
  First
  <wa-divider orientation="vertical"></wa-divider>
  Middle
  <wa-divider orientation="vertical"></wa-divider>
  Last
</div>
`);

/**
 * Slot in text to show a label in the center of the divider. Labels separate alternatives, such as two ways to sign in.
 */
export const Label = meta.story(() => `
<div class="wa-stack" style="max-width: 20rem">
  <wa-button appearance="filled" variant="brand">
    <wa-icon slot="start" name="envelope"></wa-icon>
    Sign In with Email
  </wa-button>
  <wa-divider>or</wa-divider>
  <wa-button appearance="outlined">
    <wa-icon slot="start" name="key"></wa-icon>
    Use a Passkey
  </wa-button>
</div>
`);

/**
 * Vertical dividers center the label, too.
 *
 * > **Info:** **Rendering on the server? Add the `with-label` attribute.**
 * > The label is centered once the component hydrates; `with-label` lays it out in the server-rendered markup. See [Server-Side Rendering](https://webawesome.com/docs/components/divider#ssr).
 */
export const Label2 = meta.story(() => `
<div class="wa-cluster wa-flex-nowrap">
  <wa-card class="wa-text-center">
    <strong>Tabs</strong><br />
    One keystroke
  </wa-card>
  <wa-divider orientation="vertical">vs</wa-divider>
  <wa-card class="wa-text-center">
    <strong>Spaces</strong><br />
    Same everywhere
  </wa-card>
</div>
`);

/**
 * Use the `label-placement` attribute to move the label toward either end of the divider.
 *
 * | Placement                                                                                                                                                                                | Best for                                             |
 * | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
 * | `start`                                                                                                                                                                                  | Section labels that read like a heading on the line. |
 * | `center` default | Alternatives, such as "or" between two options.      |
 * | `end`                                                                                                                                                                                    | Markers that trail content, such as a "new" line.    |
 *
 * The `--label-offset` custom property adds a line between the divider's edge and a `start` or `end` label. It's `0` by default, so the label sits `--label-spacing` from the edge.
 */
export const LabelPlacement = meta.story(() => `
<wa-divider label-placement="start">Start</wa-divider>
<wa-divider label-placement="center">Center</wa-divider>
<wa-divider label-placement="end">End</wa-divider>
<wa-divider label-placement="start" style="--label-offset: 4rem"
  >Start, offset 4rem</wa-divider
>
`);

/**
 * Use the `--label-spacing` custom property to change the amount of space between the label and the divider's lines.
 */
export const LabelSpacing = meta.story(() => `
<wa-divider>Default</wa-divider>
<wa-divider style="--label-spacing: var(--wa-space-xl)"
  >Custom --label-spacing (xl)</wa-divider
>
`);

/**
 * Slot in icons for a quiet break between sections, or place one at the `start` or `end` to open or close a passage. Size and space them by targeting the `label` part, and tint the line and the icon separately with the `--color` custom property and the part's `color`. Decorative labels don't need an accessible name.
 */
export const DecorativeLabels = meta.story(() => `
<div class="wa-stack">
  <wa-divider class="divider-flourish">
    <wa-icon family="brands" name="web-awesome"></wa-icon>
  </wa-divider>

  <wa-divider class="divider-flourish divider-nature">
    <wa-icon name="seedling" variant="solid"></wa-icon>
    <wa-icon name="leaf" variant="solid"></wa-icon>
    <wa-icon name="tree" variant="solid"></wa-icon>
  </wa-divider>

  <wa-divider class="divider-flourish" label-placement="start">
    <wa-icon name="quote-left" variant="solid"></wa-icon>
  </wa-divider>

  <wa-divider class="divider-flourish" label-placement="end">
    <wa-icon name="quote-right" variant="solid"></wa-icon>
  </wa-divider>
</div>

<style>
  .divider-flourish::part(label) {
    gap: var(--wa-space-xs);
  }

  .divider-nature {
    --color: var(--wa-color-success-border-quiet);
  }

  .divider-nature::part(label) {
    color: var(--wa-color-success-on-quiet);
  }
</style>
`);

/**
 * Use dividers in [dropdowns](https://webawesome.com/docs/components/dropdown) to visually group dropdown items. To name a group, use a [heading](https://webawesome.com/docs/components/dropdown#showing-labels-and-dividers) instead of a labeled divider, so the name is exposed to assistive technology.
 */
export const DropdownDividers = meta.story(() => `
<wa-dropdown style="max-width: 200px">
  <wa-button appearance="filled" slot="trigger" with-caret>Menu</wa-button>
  <wa-dropdown-item value="1">Option 1</wa-dropdown-item>
  <wa-dropdown-item value="2">Option 2</wa-dropdown-item>
  <wa-dropdown-item value="3">Option 3</wa-dropdown-item>
  <wa-divider></wa-divider>
  <wa-dropdown-item value="4">Option 4</wa-dropdown-item>
  <wa-dropdown-item value="5">Option 5</wa-dropdown-item>
  <wa-dropdown-item value="6">Option 6</wa-dropdown-item>
</wa-dropdown>
`);
