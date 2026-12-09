import preview from '../../.storybook/preview';

/**
 * Time pickers let users enter a time through a segmented field or select one visually from a popup column
 * picker. They support 12- and 24-hour formats, optional seconds, and locale-aware segment order.
 *
 * Time Input is the time-of-day counterpart to [Date Input](https://webawesome.com/docs/components/date-input). It renders a segmented input with hour, minute, optional seconds, and optional AM/PM spinbutton segments in the user's locale order, alongside a popup column picker modeled on Chrome's native time UI.
 *
 * Type digits to fill the focused segment (focus auto-advances when a segment can accept no further digit), use the arrow keys to step through values, and press `Alt+Down Arrow` to open the popup. The entire segmented input is one tab stop.
 */
const meta = preview.meta({
  title: 'Components/Time Input',
  component: 'wa-time-input',
});

export const Default = meta.story(() => `
<wa-time-input label="Pick a time"></wa-time-input>
`);

/**
 * The hidden form value is canonical 24-hour time, regardless of the user's locale or `hour-format`:
 *
 * | Input                        | Form value | Notes                                                           |
 * | ---------------------------- | ---------- | --------------------------------------------------------------- |
 * | Whole-minute steps (default) | `HH:mm`    | `step="60"` or any multiple; e.g. `14:30`                       |
 * | Sub-minute steps             | `HH:mm:ss` | When `step` < 60 and the seconds segment shows; e.g. `14:30:15` |
 * | 12-hour UI                   | 24-hour    | `2:30 PM` submits as `14:30`                                    |
 * | Partial input                | _(empty)_  | Until every required segment is filled                          |
 *
 * The example below renders a working form. Submit it (or change the time) and watch the console. The time input submits its value just like a native `<input type="time">`, regardless of how the user typed or what locale they used.
 */
export const FormSubmission = meta.story(() => `
<form id="tp-form-demo">
  <wa-time-input
    name="meeting_time"
    label="Meeting time"
    required
    value="14:30"
  ></wa-time-input>
  <br />
  <wa-button type="submit" appearance="filled" variant="neutral"
    >Submit</wa-button
  >
</form>
<pre id="tp-form-demo-output"></pre>
<style>
  #tp-form-demo-output {
    margin-block-start: 1rem;
    margin-block-end: 0;
    padding: 0.75rem;
    background: var(--wa-color-surface-lowered);
    border-radius: var(--wa-border-radius-m);
    font-size: 0.875em;
  }

  #tp-form-demo-output:empty {
    display: none;
  }
</style>

<script type="module">
  const form = document.getElementById('tp-form-demo');
  const output = document.getElementById('tp-form-demo-output');

  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const entries = Object.fromEntries(data.entries());
    const formatted = JSON.stringify(entries, null, 2);
    console.log('Submitted FormData:', entries);
    output.textContent = 'Submitted FormData:\\n' + formatted;
  });
</script>
`);

/** Set the `value` attribute to a time string to pre-populate the input. */
export const InitialValue = meta.story(() => `
<wa-time-input label="Meeting time" value="14:30"></wa-time-input>
`);

/**
 * Use the `label` attribute to give the time input an accessible label. For labels that contain HTML, use the `label` slot instead.
 */
export const Label = meta.story(() => `
<wa-time-input label="What time works for you?"></wa-time-input>
`);

/**
 * Add descriptive hint to a time input with the `hint` attribute. For hints that contain HTML, use the `hint` slot instead.
 */
export const Hint = meta.story(() => `
<wa-time-input
  label="Wake up"
  hint="Set the time your alarm should go off."
></wa-time-input>
`);

/**
 * Use the `start` and `end` slots to add presentational elements like `<wa-icon>` inside the input.
 */
export const StartEndDecorations = meta.story(() => `
<div class="wa-stack">
  <wa-time-input label="Start">
    <wa-icon name="hourglass-start" slot="start"></wa-icon>
  </wa-time-input>
  <wa-time-input label="End">
    <wa-icon name="hourglass-end" slot="end"></wa-icon>
  </wa-time-input>
</div>
`);

/**
 * Add the `with-clear` attribute to let users wipe their selection in a single click. The clear button only appears once a value is set.
 */
export const Clearable = meta.story(() => `
<wa-time-input label="Alarm" with-clear value="07:00"></wa-time-input>
`);

/**
 * Constrain the selectable range. The picker delegates reversed-range (overnight) semantics to the native `<input type="time">`, so `min="22:00" max="06:00"` represents an overnight range.
 */
export const MinMax = meta.story(() => `
<wa-time-input label="Office hours" min="09:00" max="17:00"></wa-time-input>
`);

/**
 * The `step` attribute is in **seconds**, matching the HTML spec. The default is `60` (one minute). Set `step` below `60` to expose a seconds segment; set it to a multiple of `60` to populate the minute column at that stride.
 */
export const Step = meta.story(() => `
<div class="wa-stack">
  <wa-time-input label="Every 5 minutes" step="300"></wa-time-input>
  <wa-time-input label="With seconds" step="1"></wa-time-input>
</div>
`);

/**
 * By default, `hour-format="auto"` follows the resolved locale. Pass `hour-format="12"` or `hour-format="24"` to override.
 */
export const Example12HourVs24Hour = meta.story(() => `
<div class="wa-stack">
  <wa-time-input label="12-hour" hour-format="12" value="09:00"></wa-time-input>
  <wa-time-input label="24-hour" hour-format="24" value="09:00"></wa-time-input>
</div>
`);

/**
 * The segment order, separators, and AM/PM strings all derive from the page's locale. Set the `lang` attribute on the host (or an ancestor) to change locales.
 */
export const Localized = meta.story(() => `
<div class="wa-stack">
  <wa-time-input
    lang="en-US"
    label="English (US)"
    value="14:30"
  ></wa-time-input>
  <wa-time-input
    lang="en-GB"
    label="English (UK)"
    value="14:30"
  ></wa-time-input>
  <wa-time-input lang="de-DE" label="German" value="14:30"></wa-time-input>
</div>
`);

/** Add a quick-pick "Now" button in the popup footer with `with-now`. */
export const NowButton = meta.story(() => `
<wa-time-input label="When?" with-now></wa-time-input>
`);

/** Use the `size` attribute to match the time input to surrounding form controls. */
export const Size = meta.story(() => `
<div class="wa-stack">
  <wa-time-input size="xs" label="Extra small"></wa-time-input>
  <wa-time-input size="s" label="Small"></wa-time-input>
  <wa-time-input size="m" label="Medium"></wa-time-input>
  <wa-time-input size="l" label="Large"></wa-time-input>
  <wa-time-input size="xl" label="Extra large"></wa-time-input>
</div>
`);

/**
 * Use the `appearance` attribute to switch between the default outlined input, a filled background, or a filled input with an outlined border.
 */
export const Appearance = meta.story(() => `
<div class="wa-stack">
  <wa-time-input appearance="outlined" label="Outlined"></wa-time-input>
  <wa-time-input appearance="filled" label="Filled"></wa-time-input>
  <wa-time-input
    appearance="filled-outlined"
    label="Filled outlined"
  ></wa-time-input>
</div>
`);

/** Use the `pill` attribute to give the input fully rounded edges. */
export const Pill = meta.story(() => `
<wa-time-input pill label="Pill"></wa-time-input>
`);

/**
 * Use the `disabled` attribute to disable the time input entirely. Disabled time inputs don't accept input, are skipped during tabbing, and don't submit a value with the form.
 */
export const Disabled = meta.story(() => `
<wa-time-input label="Disabled" value="09:00" disabled></wa-time-input>
`);

/**
 * Use the `readonly` attribute to make the time input non-editable while still allowing it to be focused and to submit its value with the form. The popup still opens for browsing.
 */
export const Readonly = meta.story(() => `
<wa-time-input label="Read-only" value="09:00" readonly></wa-time-input>
`);
