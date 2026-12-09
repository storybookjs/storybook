import preview from '../../.storybook/preview';

/**
 * OTP inputs collect one-time passcodes, PINs, and other fixed-length codes, one character per segment.
 * Use them for SMS verification, two-factor authentication, and invite codes.
 *
 * > **Info:** This component works with standard `<form>` elements. See [form controls](https://webawesome.com/docs/form-controls) for form submission and client-side validation.
 */
const meta = preview.meta({
  title: 'Components/OTP Input',
  component: 'wa-otp-input',
});

export const Default = meta.story(() => `
<wa-otp-input label="Verification code"></wa-otp-input>
`);

/**
 * Use the `label` attribute to give the field an accessible label. For labels that contain HTML, use the `label` slot instead.
 */
export const Label = meta.story(() => `
<wa-otp-input label="Security code"></wa-otp-input>
`);

/**
 * Add descriptive hint text with the `hint` attribute. For hints that contain HTML, use the `hint` slot instead.
 */
export const Hint = meta.story(() => `
<wa-otp-input
  label="Sign-in code"
  hint="Check your email for a 6-digit code."
></wa-otp-input>
`);

/** Use the `length` attribute to change the number of segments. The default is 6. */
export const Length = meta.story(() => `
<div class="wa-stack">
  <wa-otp-input label="Card PIN" length="4"></wa-otp-input>
  <wa-otp-input label="Backup code" length="8"></wa-otp-input>
</div>
`);

/**
 * Use the `type` attribute to restrict which characters are accepted.
 *
 * | Type                                                                                | Accepts            | Best for                     |
 * | ----------------------------------------------------------------------------------- | ------------------ | ---------------------------- |
 * | `numeric` default | Digits 0–9         | SMS and 2FA codes, PINs      |
 * | `alpha`                                                                             | Letters A–Z        | Letter-only codes            |
 * | `alphanumeric`                                                                      | Letters and digits | Invite codes, serial numbers |
 *
 * The `numeric` type also sets the `inputmode` attribute on the underlying input, so mobile devices show the numeric keyboard.
 */
export const Type = meta.story(() => `
<div class="wa-stack">
  <wa-otp-input label="Numeric" type="numeric"></wa-otp-input>
  <wa-otp-input label="Alpha" type="alpha"></wa-otp-input>
  <wa-otp-input label="Alphanumeric" type="alphanumeric"></wa-otp-input>
</div>
`);

/**
 * Use the `format` attribute to arrange segments into groups with literal separators. The `#` character marks a segment; any other character becomes a visual separator. Setting `format` overrides `length`, so there is no need to specify both.
 */
export const Format = meta.story(() => `
<div class="wa-stack">
  <!-- Two groups of three with a space: e.g. "ABC DEF" -->
  <wa-otp-input
    label="Invite code"
    type="alphanumeric"
    format="### ###"
  ></wa-otp-input>
  <!-- Three groups of four joined by dashes: e.g. "1234-5678-9012" -->
  <wa-otp-input
    label="License key"
    type="alphanumeric"
    format="####-####-####"
  ></wa-otp-input>
</div>
`);

/**
 * Use the `case` attribute to transform characters as they are entered. The default is `preserve`. Use `upper` to force uppercase or `lower` to force lowercase.
 */
export const Case = meta.story(() => `
<div class="wa-stack">
  <wa-otp-input label="Upper" type="alpha" case="upper"></wa-otp-input>
  <wa-otp-input label="Lower" type="alpha" case="lower"></wa-otp-input>
</div>
`);

/**
 * Add the `mask` attribute to display entered characters using `--mask-char` (a bullet, `•`, by default) instead of their real value. The value remains accessible via the `value` property, masking is display-only, and only visual: screen readers still announce entered characters.
 */
export const Mask = meta.story(() => `
<wa-otp-input label="PIN" mask length="4"></wa-otp-input>
`);

/**
 * Add the `with-mask` attribute to also show `--mask-char` as a hint in each empty segment, so the field reads like a password field even before anything is typed.
 */
export const Mask2 = meta.story(() => `
<wa-otp-input label="PIN" mask with-mask length="4"></wa-otp-input>
`);

/**
 * Customize the character with the `--mask-char` custom property. It must be a quoted string.
 */
export const Mask3 = meta.story(() => `
<wa-otp-input
  id="custom-mask-char"
  label="PIN"
  mask
  with-mask
  length="4"
></wa-otp-input>

<style>
  #custom-mask-char {
    --mask-char: '*';
  }
</style>
`);

/**
 * Use the `appearance` attribute to change the visual style of the segments. The default is `outlined`.
 */
export const Appearance = meta.story(() => `
<div class="wa-stack">
  <wa-otp-input label="Outlined" appearance="outlined"></wa-otp-input>
  <wa-otp-input label="Filled" appearance="filled"></wa-otp-input>
  <wa-otp-input
    label="Filled outlined"
    appearance="filled-outlined"
  ></wa-otp-input>
  <wa-otp-input label="Contained" appearance="contained"></wa-otp-input>
</div>
`);

/** Use the `size` attribute to change the size of each segment. The default is `m`. */
export const Size = meta.story(() => `
<div class="wa-stack">
  <wa-otp-input label="Extra small" size="xs"></wa-otp-input>
  <wa-otp-input label="Small" size="s"></wa-otp-input>
  <wa-otp-input label="Medium" size="m"></wa-otp-input>
  <wa-otp-input label="Large" size="l"></wa-otp-input>
  <wa-otp-input label="Extra large" size="xl"></wa-otp-input>
</div>
`);

/** Use the `disabled` attribute to prevent interaction. */
export const Disabled = meta.story(() => `
<wa-otp-input label="Verification code" disabled value="391824"></wa-otp-input>
`);

/**
 * Use the `readonly` attribute to display a value without allowing edits. Unlike `disabled`, a readonly field still receives focus and participates in form submission.
 */
export const Readonly = meta.story(() => `
<wa-otp-input label="Confirmation code" readonly value="483920"></wa-otp-input>
`);

/**
 * Use the `value` attribute to prefill the segments — for example, when a code arrives in a link's query parameter.
 */
export const InitialValue = meta.story(() => `
<wa-otp-input label="Magic link code" value="271828"></wa-otp-input>
`);

/**
 * Pasting a full code fills all segments in one step. Characters that don't match the `type` attribute are silently dropped, so pasting `"ABC-123"` into a `numeric` field produces `123`.
 */
export const Pasting = meta.story(() => `
<wa-copy-button value="314159">
  <wa-button appearance="filled">
    <wa-icon slot="start" name="clipboard"></wa-icon>
    Copy code: 314159
  </wa-button>
</wa-copy-button>

<wa-divider></wa-divider>

<wa-otp-input label="Paste your code below"></wa-otp-input>
`);

/**
 * Add the `autosubmit` attribute to submit the containing form automatically when the last segment is filled. The `wa-complete` event fires first and is cancelable — call `preventDefault()` to stop the submission.
 *
 * To run your own logic on completion instead — verify the code over the network, unlock a button — listen for the `wa-complete` event without setting `autosubmit`.
 */
export const Autosubmit = meta.story(() => `
<form class="autosubmit">
  <wa-otp-input
    name="code"
    label="SMS verification code"
    autosubmit
  ></wa-otp-input>
</form>

<script type="module">
  const form = document.querySelector('.autosubmit');

  form.addEventListener('submit', event => {
    event.preventDefault();
    alert(\`Submitted code: \${new FormData(event.target).get('code')}\`);
  });
</script>
`);

/**
 * Add the `required` attribute to require a value before submission. A partial entry (some segments filled, but not all) is always invalid regardless of `required`, with the `tooShort` validity flag set.
 */
export const Validation = meta.story(() => `
<form class="validation">
  <wa-otp-input name="code" label="Two-factor code" required></wa-otp-input>
  <br />
  <wa-button appearance="filled" type="submit">Continue</wa-button>
</form>

<script type="module">
  const form = document.querySelector('.validation');

  form.addEventListener('submit', event => {
    event.preventDefault();
    alert('Code accepted!');
  });
</script>
`);

/**
 * Use the `setCustomValidity()` method to set a custom validation message. This will prevent the form from submitting and make the browser display the error message you provide. To clear the error, call this function with an empty string.
 */
export const CustomValidity = meta.story(() => `
<form class="custom-validity">
  <wa-otp-input
    name="code"
    label="Verification code"
    hint="The correct code is 314159."
    required
  ></wa-otp-input>
  <br />
  <wa-button appearance="filled" type="submit">Verify</wa-button>
</form>

<script type="module">
  const form = document.querySelector('.custom-validity');
  const otp = form.querySelector('wa-otp-input');

  otp.addEventListener('input', () => {
    // Only flag complete entries — partial input is already invalid via tooShort
    const isValid = otp.value.length < otp.length || otp.value === '314159';
    otp.setCustomValidity(
      isValid ? '' : 'That code didn’t match. Check your device and try again.',
    );
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    alert('Code accepted!');
  });
</script>
`);

/**
 * Use the `--segment-size`, `--segment-gap`, and `--segment-border-radius` custom properties along with [CSS parts](https://webawesome.com/docs/components/otp-input#css-parts) to style the segments, including their border and background.
 */
export const Customizing = meta.story(() => `
<wa-otp-input id="styled-otp" label="Card PIN" length="4"></wa-otp-input>

<style>
  #styled-otp {
    --segment-size: 3.5rem;
    --segment-gap: 0.75rem;
    --segment-border-radius: 0.75rem;
  }

  #styled-otp::part(segment) {
    font-size: 1.5rem;
    font-weight: 700;
    background-color: var(--wa-color-brand-fill-quiet);
    border-color: var(--wa-color-brand-border-loud);
  }
</style>
`);

/**
 * Combine CSS parts with [custom states](https://webawesome.com/docs/form-controls#custom-validation-styles) to react to what the control is doing. For example, coloring the segments green once the code is fully entered (`--filled`), or red while it's invalid (`invalid`). This example uses `invalid` rather than `user-invalid` so the customization is visible right away, without requiring you to interact with the field first. Type a full code to see it turn green instead:
 */
export const Customizing2 = meta.story(() => `
<wa-otp-input
  class="stateful-otp"
  label="Two-factor code"
  required
></wa-otp-input>

<style>
  .stateful-otp:state(--filled)::part(segment) {
    background-color: var(--wa-color-success-fill-quiet);
    border-color: var(--wa-color-success-border-loud);
  }

  .stateful-otp:state(invalid)::part(segment) {
    border-color: var(--wa-color-danger-border-loud);
  }
</style>
`);
