import preview from '../../.storybook/preview';

/**
 * Formats a date or time for display using the specified locale and options. Powered by the
 * Intl.DateTimeFormat API for consistent, localized output.
 */
const meta = preview.meta({
  title: 'Components/Format Date',
  component: 'wa-format-date',
});

export const Default = meta.story(() => `
<!-- Web Awesome 3 release date 🎉 -->
<wa-format-date date="2025-12-02T00:00:00-05:00"></wa-format-date>
`);

/**
 * Formatting options are based on those found in the [`Intl.DateTimeFormat` API](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat). When formatting options are provided, the date/time will be formatted according to those values. When no formatting options are provided, a localized, numeric date will be displayed instead.
 */
export const DateTimeFormat = meta.story(() => `
<!-- Human-readable date -->
<wa-format-date month="long" day="numeric" year="numeric"></wa-format-date
><br />

<!-- Time -->
<wa-format-date hour="numeric" minute="numeric"></wa-format-date><br />

<!-- Weekday -->
<wa-format-date weekday="long"></wa-format-date><br />

<!-- Month -->
<wa-format-date month="long"></wa-format-date><br />

<!-- Year -->
<wa-format-date year="numeric"></wa-format-date><br />

<!-- No formatting options -->
<wa-format-date></wa-format-date>
`);

/**
 * By default, the browser will determine whether to use 12-hour or 24-hour time. To force one or the other, set the `hour-format` attribute to `12` or `24`.
 */
export const HourFormat = meta.story(() => `
<wa-format-date
  hour="numeric"
  minute="numeric"
  hour-format="12"
></wa-format-date
><br />
<wa-format-date
  hour="numeric"
  minute="numeric"
  hour-format="24"
></wa-format-date>
`);

/** Use the `lang` attribute to set the date/time formatting locale. */
export const Localization = meta.story(() => `
English: <wa-format-date lang="en"></wa-format-date><br />
French: <wa-format-date lang="fr"></wa-format-date><br />
Russian: <wa-format-date lang="ru"></wa-format-date>
`);
