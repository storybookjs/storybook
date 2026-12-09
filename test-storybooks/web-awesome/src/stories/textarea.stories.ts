import preview from '../../.storybook/preview';

/**
 * Textareas collect multi-line text input from the user, with optional resizing and character counting.
 *
 * > **Info:** This component works with standard `<form>` elements. See [form controls](https://webawesome.com/docs/form-controls) for form submission and client-side validation.
 */
const meta = preview.meta({
  title: 'Components/Textarea',
  component: 'wa-textarea',
});

export const Default = meta.story(() => `
<wa-textarea label="Feedback"></wa-textarea>
`);

/**
 * Use the `label` attribute to give the textarea an accessible label. For labels that contain HTML, use the `label` slot instead.
 */
export const Label = meta.story(() => `
<wa-textarea label="Comments"></wa-textarea>
`);

/**
 * Add a descriptive hint to a textarea with the `hint` attribute. For hints that contain HTML, use the `hint` slot instead.
 */
export const Hint = meta.story(() => `
<wa-textarea
  label="Feedback"
  hint="Please tell us what you think."
></wa-textarea>
`);

/** Use the `placeholder` attribute to add a placeholder. */
export const Placeholder = meta.story(() => `
<wa-textarea label="Comments" placeholder="Share your thoughts"></wa-textarea>
`);

/** Use the `appearance` attribute to change the textarea's visual appearance. */
export const Appearance = meta.story(() => `
<div class="wa-stack">
  <wa-textarea appearance="outlined" placeholder="outlined"></wa-textarea>
  <wa-textarea appearance="filled" placeholder="filled"></wa-textarea>
  <wa-textarea
    appearance="filled-outlined"
    placeholder="filled-outlined"
  ></wa-textarea>
</div>
`);

/** Use the `disabled` attribute to disable a textarea. */
export const Disabled = meta.story(() => `
<wa-textarea placeholder="Disabled" disabled></wa-textarea>
`);

/**
 * Use the `readonly` attribute to keep a value visible but uneditable. Unlike `disabled`, a readonly textarea stays focusable and its value is still submitted with the form.
 */
export const Readonly = meta.story(() => `
<wa-textarea
  label="Release notes"
  value="Fixed a handful of bugs and polished the edges."
  readonly
></wa-textarea>
`);

/** Use the `size` attribute to change a textarea's size. */
export const Size = meta.story(() => `
<div class="wa-stack">
  <wa-textarea size="xs" placeholder="Extra small"></wa-textarea>
  <wa-textarea size="s" placeholder="Small"></wa-textarea>
  <wa-textarea size="m" placeholder="Medium"></wa-textarea>
  <wa-textarea size="l" placeholder="Large"></wa-textarea>
  <wa-textarea size="xl" placeholder="Extra large"></wa-textarea>
</div>
`);

/** Use the `rows` attribute to change the number of text rows that show by default. */
export const Rows = meta.story(() => `
<wa-textarea rows="2"></wa-textarea>
`);

/**
 * Use the `resize` attribute to control how the user can resize the textarea.
 *
 * | Mode                 | Behavior                                   | Best for                             |
 * | -------------------- | ------------------------------------------ | ------------------------------------ |
 * | `vertical` (default) | Drag the bottom edge to change the height  | Most multi-line fields               |
 * | `none`               | Resizing is disabled                       | Fixed layouts where height must hold |
 * | `horizontal`         | Drag the side edge to change the width     | Adjusting line length                |
 * | `both`               | Drag the corner to change width and height | Free-form editing                    |
 * | `auto`               | Grows to fit its content as the user types | Inputs whose length varies a lot     |
 *
 * The default, `vertical`, lets the user drag the bottom edge to resize the field.
 */
export const Resize = meta.story(() => `
<wa-textarea label="Feedback" resize="vertical"></wa-textarea>
`);

/** Set `resize` to `auto` and the textarea grows to fit its content as the user types. */
export const Resize2 = meta.story(() => `
<wa-textarea label="Comments" resize="auto"></wa-textarea>
`);

/**
 * Add the `with-count` attribute to show a character count below the textarea. When combined with `maxlength`, the count shows remaining characters instead.
 *
 * > **Info:** **The character count is announced to screen readers.**
 * > It's exposed through a live region so assistive technologies announce updates as the user types.
 */
export const CharacterCount = meta.story(() => `
<div class="wa-stack">
  <wa-textarea
    label="Comments"
    hint="Share your thoughts with us"
    with-count
  ></wa-textarea>
  <wa-textarea
    label="Bio"
    hint="Tell us a little about yourself"
    with-count
    maxlength="100"
  ></wa-textarea>
</div>
`);

/** Use the `value` attribute to set an initial value. */
export const InitialValue = meta.story(() => `
<wa-textarea value="Write something awesome!"></wa-textarea>
`);
