import preview from '../../.storybook/preview';

/**
 * Inputs collect single-line data from the user, such as text, numbers, email addresses, and passwords. They
 * support labels, hints, validation, and prefix or suffix slots.
 *
 * > **Info:** This component works with standard `<form>` elements. See [form controls](https://webawesome.com/docs/form-controls) for form submission and client-side validation.
 */
const meta = preview.meta({
  title: 'Components/Input',
  component: 'wa-input',
});

export const Default = meta.story(() => `
<wa-input label="Name"></wa-input>
`);

/**
 * Use the `label` attribute to give the input an accessible label. For labels that contain HTML, use the `label` slot instead.
 */
export const Label = meta.story(() => `
<wa-input label="What is your name?"></wa-input>
`);

/**
 * Add descriptive hint to an input with the `hint` attribute. For hints that contain HTML, use the `hint` slot instead.
 */
export const Hint = meta.story(() => `
<wa-input
  label="Nickname"
  hint="What would you like people to call you?"
></wa-input>
`);

/** Use the `placeholder` attribute to add a placeholder. */
export const Placeholder = meta.story(() => `
<wa-input label="Search" placeholder="Search the docs"></wa-input>
`);

/** Add the `with-clear` attribute to add a clear button when the input has content. */
export const Clearable = meta.story(() => `
<wa-input placeholder="Clearable" with-clear></wa-input>
`);

/**
 * Add the `password-toggle` attribute to add a toggle button that will show the password when activated.
 */
export const TogglePassword = meta.story(() => `
<wa-input
  type="password"
  placeholder="Password Toggle"
  password-toggle
></wa-input>
`);

/** Use the `appearance` attribute to change the input's visual appearance. */
export const Appearance = meta.story(() => `
<div class="wa-stack">
  <wa-input appearance="outlined" placeholder="outlined"></wa-input>
  <wa-input appearance="filled" placeholder="filled"></wa-input>
  <wa-input
    appearance="filled-outlined"
    placeholder="filled-outlined"
  ></wa-input>
</div>
`);

/** Use the `disabled` attribute to disable an input. */
export const Disabled = meta.story(() => `
<wa-input placeholder="Disabled" disabled></wa-input>
`);

/**
 * Use the `readonly` attribute to keep a value visible but uneditable. Unlike `disabled`, a readonly input stays focusable and its value is still submitted with the form.
 */
export const Readonly = meta.story(() => `
<wa-input label="Account ID" value="WA-2049" readonly></wa-input>
`);

/** Use the `size` attribute to change an input's size. */
export const Size = meta.story(() => `
<div class="wa-stack">
  <wa-input size="xs" placeholder="Extra small"></wa-input>
  <wa-input size="s" placeholder="Small"></wa-input>
  <wa-input size="m" placeholder="Medium"></wa-input>
  <wa-input size="l" placeholder="Large"></wa-input>
  <wa-input size="xl" placeholder="Extra large"></wa-input>
</div>
`);

/** Use the `pill` attribute to give inputs rounded edges. */
export const Pill = meta.story(() => `
<wa-input placeholder="Search" pill></wa-input>
`);

/** The `type` attribute controls the type of input the browser renders. */
export const InputTypes = meta.story(() => `
<div class="wa-stack">
  <wa-input type="email" placeholder="Email"></wa-input>
  <wa-input type="number" placeholder="Number"></wa-input>
  <wa-input type="date" placeholder="Date"></wa-input>
</div>
`);

/**
 * Use the `start` and `end` slots to add presentational elements like `<wa-icon>` within the input.
 */
export const StartEndDecorations = meta.story(() => `
<div class="wa-stack">
  <wa-input label="Search" placeholder="Search the docs">
    <wa-icon name="magnifying-glass" slot="start"></wa-icon>
  </wa-input>
  <wa-input label="Website" placeholder="example.com">
    <wa-icon name="globe" slot="start"></wa-icon>
    <wa-icon name="circle-info" slot="end"></wa-icon>
  </wa-input>
</div>
`);

/**
 * Use [CSS parts](https://webawesome.com/docs/components/input#css-parts) to customize the way form controls are drawn. This example uses CSS grid to position the label to the left of the control, but the possible orientations are nearly endless. The same technique works for inputs, textareas, radio groups, and similar form controls. The label part is a flex container, so align it with `justify-content` rather than `text-align`.
 *
 * > **Info:** **Labels sit at the end of their column so every one is the same distance from its field.**
 * > Start-aligned labels leave a different-sized gap on each row, which makes it harder to see which label belongs to which field.
 */
export const CustomizingLabelPosition = meta.story(() => `
<div class="label-on-left">
  <wa-input label="Name" hint="Enter your name"></wa-input>
  <wa-input
    label="Email address"
    type="email"
    hint="Enter your email"
  ></wa-input>
  <wa-textarea
    label="Bio"
    hint="Tell us something about yourself"
  ></wa-textarea>
</div>

<style>
  .label-on-left {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--wa-space-l);
    align-items: center;

    wa-input,
    wa-textarea {
      grid-column: 1 / -1;
      grid-row-end: span 2;
      display: grid;
      grid-template-columns: subgrid;
      gap: 0 var(--wa-space-l);
      align-items: center;
    }

    wa-textarea {
      align-items: start;

      &::part(form-control-label) {
        padding-block-start: var(--wa-form-control-padding-block);
      }
    }

    ::part(form-control-label) {
      justify-content: end;
    }

    ::part(hint) {
      grid-column: 2;
    }
  }
</style>
`);
