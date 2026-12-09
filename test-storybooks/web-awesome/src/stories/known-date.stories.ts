import preview from '../../.storybook/preview';

/**
 * Known dates let users enter dates they already know, like birthdays and expirations, in separate day, month,
 * and year fields.
 *
 * Known Date collects a date the user already knows — a birthday, a passport issue date, an expiration — through three separate fields for day, month, and year. It follows the [UK Government Design System date input pattern](https://design-system.service.gov.uk/components/date-input/): a labeled `<fieldset>` wraps three plain `<input>` elements, the user types each part themselves, and the host submits a single canonical ISO date.
 *
 * > **Info:** **Need a calendar, ranges, or browsing?**
 * > Use [`<wa-date-input>`](https://webawesome.com/docs/components/date-input) instead. Known Date is intentionally simple: no popup calendar, no auto-advance between fields, and no clever parsing.
 */
const meta = preview.meta({
  title: 'Components/Known Date',
  component: 'wa-known-date',
});

export const Default = meta.story(() => `
<wa-known-date label="When was your passport issued?"></wa-known-date>
`);

/**
 * The hidden form value is canonical ISO 8601 (`YYYY-MM-DD`), regardless of the locale used to render the fields:
 *
 * | Entry                           | Form value                         |
 * | ------------------------------- | ---------------------------------- |
 * | Complete, valid date            | `YYYY-MM-DD` (e.g. `2007-03-27`)   |
 * | Partial (one or two fields)     | _(empty)_ — omitted from form data |
 * | Invalid date (e.g. 30 February) | _(empty)_                          |
 */
export const FormSubmission = meta.story(() => `
<form id="kd-form-demo">
  <wa-known-date
    name="dob"
    label="Date of birth"
    required
    value="2007-03-27"
  ></wa-known-date>
  <br />
  <wa-button type="submit" appearance="filled" variant="neutral"
    >Submit</wa-button
  >
</form>

<pre id="kd-form-demo-output"></pre>

<style>
  #kd-form-demo-output {
    margin-block-start: 1rem;
    margin-block-end: 0;
    padding: 0.75rem;
    background: var(--wa-color-surface-lowered);
    border-radius: var(--wa-border-radius-m);
    font-size: 0.875em;
  }

  #kd-form-demo-output:empty {
    display: none;
  }
</style>

<script type="module">
  const form = document.getElementById('kd-form-demo');
  const output = document.getElementById('kd-form-demo-output');

  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const entries = Object.fromEntries(data.entries());
    const formatted = JSON.stringify(entries, null, 2);
    output.textContent = 'Submitted FormData:\\n' + formatted;
  });
</script>
`);

/** Set the `value` attribute to an ISO date to pre-fill the three fields. */
export const InitialValue = meta.story(() => `
<wa-known-date label="Date of birth" value="1990-04-15"></wa-known-date>
`);

/**
 * Use the `hint` attribute (or slot) to show an example value. The hint is associated with each field via `aria-describedby`, so screen readers announce it when any field receives focus.
 */
export const Hint = meta.story(() => `
<wa-known-date
  label="When was your passport issued?"
  hint="For example, 27 3 2007"
></wa-known-date>
`);

/**
 * The three fields render in the natural order for the inherited `lang` (or the explicit `locale` attribute). The labels stay the same; only the position changes.
 */
export const LocaleAwareFieldOrder = meta.story(() => `
<div class="wa-stack">
  <wa-known-date label="UK order" lang="en-GB"></wa-known-date>
  <wa-known-date label="US order" lang="en-US"></wa-known-date>
  <wa-known-date label="Japanese order" lang="ja-JP"></wa-known-date>
</div>
`);

/**
 * Constrain the accepted range with `min` and `max`. Values outside the range are reported as invalid.
 */
export const MinMax = meta.story(() => `
<wa-known-date
  label="Birthday"
  min="1900-01-01"
  max="2099-12-31"
></wa-known-date>
`);

/**
 * Set `required` to make the date input required for form submission. Like other form controls, validation surfaces through the browser's native constraint validation flow: submitting a form with an empty or partially filled date input prevents submission and shows the browser's validation message. No error appears while the user is simply filling in or tabbing between the fields.
 */
export const Required = meta.story(() => `
<form>
  <wa-known-date label="Date of birth" required></wa-known-date>
  <br />
  <wa-button type="submit" appearance="filled" variant="neutral"
    >Submit</wa-button
  >
</form>
`);

/** Use the `disabled` attribute to disable a date field. */
export const Disabled = meta.story(() => `
<wa-known-date label="Birthday" value="2007-03-27" disabled></wa-known-date>
`);

/**
 * Use the `readonly` attribute to keep a value visible but uneditable. Unlike `disabled`, a readonly date field stays focusable and its value is still submitted with the form.
 */
export const Readonly = meta.story(() => `
<wa-known-date label="Member since" value="2007-03-27" readonly></wa-known-date>
`);

/**
 * Set `autocomplete="bday"` to enable browser autofill for birthdays. The host expands the family into per-field tokens (`bday-day`, `bday-month`, `bday-year`).
 */
export const Autocomplete = meta.story(() => `
<wa-known-date label="Date of birth" autocomplete="bday"></wa-known-date>
`);

export const Size = meta.story(() => `
<div class="wa-stack">
  <wa-known-date label="Extra small" size="xs"></wa-known-date>
  <wa-known-date label="Small" size="s"></wa-known-date>
  <wa-known-date label="Medium (default)" size="m"></wa-known-date>
  <wa-known-date label="Large" size="l"></wa-known-date>
  <wa-known-date label="Extra large" size="xl"></wa-known-date>
</div>
`);

export const Appearance = meta.story(() => `
<div class="wa-stack">
  <wa-known-date
    label="Outlined (default)"
    appearance="outlined"
  ></wa-known-date>
  <wa-known-date label="Filled" appearance="filled"></wa-known-date>
  <wa-known-date
    label="Filled outlined"
    appearance="filled-outlined"
  ></wa-known-date>
</div>
`);

/**
 * Use the `pill` attribute to give each field rounded edges.
 *
 * <!-- Demo styles -->
 * <style>
 *   wa-known-date {
 *     max-width: 360px;
 *   }
 * </style>
 */
export const Pill = meta.story(() => `
<wa-known-date label="Pill" pill></wa-known-date>
`);
