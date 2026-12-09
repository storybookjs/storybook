import preview from '../../.storybook/preview';

/**
 * Number inputs let users enter and edit numeric values, with optional stepper buttons for incrementing and
 * decrementing. Use them for quantities, measurements, and other numeric form fields.
 *
 * > **Info:** This component works with standard `<form>` elements. See [form controls](https://webawesome.com/docs/form-controls) for form submission and client-side validation.
 */
const meta = preview.meta({
  title: 'Components/Number Input',
  component: 'wa-number-input',
});

export const Default = meta.story(() => `
<wa-number-input
  label="Quantity"
  value="1"
  style="max-width: 260px"
></wa-number-input>
`);

/**
 * Use the `label` attribute to give the input an accessible label. For labels that contain HTML, use the `label` slot instead.
 */
export const Label = meta.story(() => `
<wa-number-input
  label="How many items?"
  style="max-width: 260px"
></wa-number-input>
`);

/**
 * Add descriptive hint to an input with the `hint` attribute. For hints that contain HTML, use the `hint` slot instead.
 */
export const Hint = meta.story(() => `
<wa-number-input
  label="Order quantity"
  hint="Enter the number of items you'd like to order"
  style="max-width: 260px"
></wa-number-input>
`);

/** Use the `placeholder` attribute to add a placeholder. */
export const Placeholder = meta.story(() => `
<wa-number-input
  placeholder="Enter a number"
  style="max-width: 260px"
></wa-number-input>
`);

/** Use the `appearance` attribute to change the input's visual appearance. */
export const Appearance = meta.story(() => `
<div class="wa-stack">
  <wa-number-input
    label="Outlined"
    appearance="outlined"
    value="42"
    style="max-width: 260px"
  ></wa-number-input>
  <wa-number-input
    label="Filled"
    appearance="filled"
    value="42"
    style="max-width: 260px"
  ></wa-number-input>
  <wa-number-input
    label="Filled Outlined"
    appearance="filled-outlined"
    value="42"
    style="max-width: 260px"
  ></wa-number-input>
</div>
`);

/** Use the `disabled` attribute to disable an input. */
export const Disabled = meta.story(() => `
<wa-number-input
  label="Disabled"
  value="100"
  disabled
  style="max-width: 260px"
></wa-number-input>
`);

/**
 * Use the `readonly` attribute to keep a value visible but uneditable. Unlike `disabled`, a readonly input stays focusable and its value is still submitted with the form.
 */
export const Readonly = meta.story(() => `
<wa-number-input
  label="Readonly"
  value="42"
  readonly
  style="max-width: 260px"
></wa-number-input>
`);

/** Use the `size` attribute to change an input's size. */
export const Size = meta.story(() => `
<div class="wa-stack">
  <wa-number-input
    label="Extra Small"
    size="xs"
    value="5"
    style="max-width: 260px"
  ></wa-number-input>
  <wa-number-input
    label="Small"
    size="s"
    value="10"
    style="max-width: 260px"
  ></wa-number-input>
  <wa-number-input
    label="Medium"
    size="m"
    value="20"
    style="max-width: 260px"
  ></wa-number-input>
  <wa-number-input
    label="Large"
    size="l"
    value="30"
    style="max-width: 260px"
  ></wa-number-input>
  <wa-number-input
    label="Extra Large"
    size="xl"
    value="40"
    style="max-width: 260px"
  ></wa-number-input>
</div>
`);

/** Use the `pill` attribute to give inputs rounded edges. */
export const Pill = meta.story(() => `
<wa-number-input
  label="Quantity"
  pill
  value="5"
  style="max-width: 260px"
></wa-number-input>
`);

/**
 * Use the `min` and `max` attributes to set a minimum and maximum value. Use the `step` attribute to change the granularity the value must adhere to when using the stepper buttons or arrow keys.
 */
export const MinMaxStep = meta.story(() => `
<wa-number-input
  label="Donation amount"
  hint="Amount in dollars (10-100, increments of 5)"
  min="10"
  max="100"
  step="5"
  value="25"
  style="max-width: 260px"
></wa-number-input>
`);

/**
 * Add the `without-steppers` attribute to remove the increment and decrement buttons.
 *
 * > **Info:** **The keyboard still works.**
 * > With the steppers hidden, the arrow keys can still increment and decrement the value.
 */
export const HidingTheSteppers = meta.story(() => `
<wa-number-input
  label="No steppers"
  value="50"
  without-steppers
  style="max-width: 260px"
></wa-number-input>
`);

/**
 * Use the `increment-icon` and `decrement-icon` slots to replace the default stepper button icons.
 */
export const CustomStepperIcons = meta.story(() => `
<wa-number-input label="Custom icons" value="5" style="max-width: 260px">
  <wa-icon slot="increment-icon" name="plus"></wa-icon>
  <wa-icon slot="decrement-icon" name="minus"></wa-icon>
</wa-number-input>
`);

/**
 * Use the `start` and `end` slots to add presentational elements like `<wa-icon>` within the input.
 */
export const StartEndDecorations = meta.story(() => `
<div class="wa-stack">
  <wa-number-input label="Price" value="100" style="max-width: 260px">
    <wa-icon slot="start" name="dollar-sign"></wa-icon>
  </wa-number-input>
  <wa-number-input label="Quantity" value="3" style="max-width: 260px">
    <wa-icon slot="end" name="cart-shopping"></wa-icon>
  </wa-number-input>
</div>
`);

/**
 * Use [CSS parts](https://webawesome.com/docs/components/number-input#css-parts) to customize the way form controls are drawn. This example uses CSS grid to position the label to the left of the control, but the possible orientations are nearly endless. The same technique works for inputs, textareas, radio groups, and similar form controls. The label part is a flex container, so align it with `justify-content` rather than `text-align`.
 *
 * > **Info:** **Labels sit at the end of their column so every one is the same distance from its field.**
 * > Start-aligned labels leave a different-sized gap on each row, which makes it harder to see which label belongs to which field.
 */
export const CustomizingLabelPosition = meta.story(() => `
<div class="label-on-left">
  <wa-number-input
    label="Quantity"
    hint="How many do you need?"
    value="1"
  ></wa-number-input>
  <wa-number-input
    label="Price"
    hint="Cost per unit"
    value="25"
  ></wa-number-input>
</div>

<style>
  .label-on-left {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--wa-space-l);
    align-items: center;

    wa-number-input {
      grid-column: 1 / -1;
      grid-row-end: span 2;
      display: grid;
      grid-template-columns: subgrid;
      gap: 0 var(--wa-space-l);
      align-items: center;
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

/**
 * Use the `required` attribute to make the field required. Combine with `min` and `max` for range validation.
 */
export const Validation = meta.story(() => `
<form class="number-input-validation">
  <wa-number-input
    name="quantity"
    label="Quantity"
    hint="Enter a value between 1 and 10"
    min="1"
    max="10"
    required
    style="max-width: 260px"
  ></wa-number-input>
  <br />
  <wa-number-input
    name="price"
    label="Price"
    hint="Must be a multiple of 0.25"
    min="0"
    step="0.25"
    required
    style="max-width: 260px"
  ></wa-number-input>
  <br />
  <wa-button appearance="filled" type="submit" variant="neutral"
    >Submit</wa-button
  >
  <wa-button appearance="filled" type="reset" variant="neutral"
    >Reset</wa-button
  >
</form>

<script type="module">
  const form = document.querySelector('.number-input-validation');

  form.addEventListener('submit', event => {
    event.preventDefault();

    // Log data to the console for the demo
    console.log(...new FormData(form));
  });
</script>
`);
