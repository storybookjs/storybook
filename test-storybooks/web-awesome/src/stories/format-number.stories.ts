import preview from '../../.storybook/preview';

/**
 * Formats a number for display using the specified locale and options, including currency, percent, and unit
 * styles. Powered by the Intl.NumberFormat API.
 *
 * Localization is handled by the browser's [`Intl.NumberFormat` API](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat). No language packs are required.
 */
const meta = preview.meta({
  title: 'Components/Format Number',
  component: 'wa-format-number',
});

export const Default = meta.story(() => `
<div class="format-number-overview">
  <wa-format-number value="1000"></wa-format-number>

  <wa-divider></wa-divider>

  <wa-input
    type="number"
    value="1000"
    label="Number to Format"
    style="max-width: 180px"
  ></wa-input>
</div>

<script type="module">
  const container = document.querySelector('.format-number-overview');
  const formatter = container.querySelector('wa-format-number');
  const input = container.querySelector('wa-input');

  input.addEventListener('input', () => (formatter.value = input.value || 0));
</script>
`);

/** To get the value as a percent, set the `type` attribute to `percent`. */
export const Percentage = meta.story(() => `
<wa-format-number type="percent" value="0"></wa-format-number><br />
<wa-format-number type="percent" value="0.25"></wa-format-number><br />
<wa-format-number type="percent" value="0.50"></wa-format-number><br />
<wa-format-number type="percent" value="0.75"></wa-format-number><br />
<wa-format-number type="percent" value="1"></wa-format-number>
`);

/** Use the `lang` attribute to set the number formatting locale. */
export const Localization = meta.story(() => `
English:
<wa-format-number
  value="2000"
  lang="en"
  minimum-fraction-digits="2"
></wa-format-number
><br />
German:
<wa-format-number
  value="2000"
  lang="de"
  minimum-fraction-digits="2"
></wa-format-number
><br />
Russian:
<wa-format-number
  value="2000"
  lang="ru"
  minimum-fraction-digits="2"
></wa-format-number>
`);

/**
 * To format a number as a monetary value, set the `type` attribute to `currency` and set the `currency` attribute to the desired ISO 4217 currency code. You should also specify `lang` to ensure the number is formatted correctly for the target locale.
 */
export const Currency = meta.story(() => `
<wa-format-number
  type="currency"
  currency="USD"
  value="2000"
  lang="en-US"
></wa-format-number
><br />
<wa-format-number
  type="currency"
  currency="GBP"
  value="2000"
  lang="en-GB"
></wa-format-number
><br />
<wa-format-number
  type="currency"
  currency="EUR"
  value="2000"
  lang="de"
></wa-format-number
><br />
<wa-format-number
  type="currency"
  currency="RUB"
  value="2000"
  lang="ru"
></wa-format-number
><br />
<wa-format-number
  type="currency"
  currency="CNY"
  value="2000"
  lang="zh-cn"
></wa-format-number>
`);
