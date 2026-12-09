import preview from '../../.storybook/preview';

/**
 * Switches toggle a single setting on or off and apply the change immediately, without requiring a form
 * submission.
 *
 * > **Info:** This component works with standard `<form>` elements. See [form controls](https://webawesome.com/docs/form-controls) for form submission and client-side validation.
 */
const meta = preview.meta({
  title: 'Components/Switch',
  component: 'wa-switch',
});

export const Default = meta.story(() => `
<wa-switch>Enable notifications</wa-switch>
`);

/**
 * Add label text as the switch's default content. For labels that contain HTML, slot the markup in directly.
 */
export const Label = meta.story(() => `
<wa-switch>Subscribe to the newsletter</wa-switch>
`);

/**
 * Add descriptive hint to a switch with the `hint` attribute. For hints that contain HTML, use the `hint` slot instead.
 */
export const Hint = meta.story(() => `
<wa-switch hint="You can change this at any time in settings."
  >Email me about new releases</wa-switch
>
`);

/**
 * Use the `checked` attribute to activate the switch.
 *
 * > **Info:** **`checked` sets the initial value, not the current state.**
 * > Consistent with native checkboxes, it doesn't reflect later changes. To toggle the checked state with JavaScript, use the `checked` property instead. To target checked switches with CSS, use the `:state(checked)` selector.
 */
export const InitialValue = meta.story(() => `
<wa-switch checked>Remember this device</wa-switch>
`);

/** Use the `disabled` attribute to disable the switch. */
export const Disabled = meta.story(() => `
<wa-switch disabled>Sync over cellular</wa-switch>
`);

/** Use the `size` attribute to change a switch's size. */
export const Size = meta.story(() => `
<div class="wa-stack">
  <wa-switch size="xs">Extra Small</wa-switch>
  <wa-switch size="s">Small</wa-switch>
  <wa-switch size="m">Medium</wa-switch>
  <wa-switch size="l">Large</wa-switch>
  <wa-switch size="xl">Extra Large</wa-switch>
</div>
`);

/** Use the available custom properties to change how the switch is styled. */
export const CustomProperties = meta.story(() => `
<wa-switch style="--width: 80px; --height: 40px; --thumb-size: 36px"
  >Really big</wa-switch
>
`);
