import preview from '../../.storybook/preview';

/**
 * Formats a number of bytes as a human-readable string with the appropriate unit, such as kB, MB, or GB.
 * Supports both byte and bit units with configurable locale.
 */
const meta = preview.meta({
  title: 'Components/Format Bytes',
  component: 'wa-format-bytes',
});

export const Default = meta.story(() => `
<div class="format-bytes-overview">
  The file is <wa-format-bytes value="1000"></wa-format-bytes> in size.

  <wa-divider></wa-divider>

  <wa-input
    type="number"
    value="1000"
    label="Number to Format"
    style="max-width: 180px"
  ></wa-input>
</div>

<script type="module">
  const container = document.querySelector('.format-bytes-overview');
  const formatter = container.querySelector('wa-format-bytes');
  const input = container.querySelector('wa-input');

  input.addEventListener('input', () => (formatter.value = input.value || 0));
</script>
`);

/** Set the `value` attribute to a number to get the value in bytes. */
export const Bytes = meta.story(() => `
<wa-format-bytes value="12"></wa-format-bytes><br />
<wa-format-bytes value="1200"></wa-format-bytes><br />
<wa-format-bytes value="1200000"></wa-format-bytes><br />
<wa-format-bytes value="1200000000"></wa-format-bytes>
`);

/** To get the value in bits, set the `unit` attribute to `bit`. */
export const Bits = meta.story(() => `
<wa-format-bytes value="12" unit="bit"></wa-format-bytes><br />
<wa-format-bytes value="1200" unit="bit"></wa-format-bytes><br />
<wa-format-bytes value="1200000" unit="bit"></wa-format-bytes><br />
<wa-format-bytes value="1200000000" unit="bit"></wa-format-bytes>
`);

/** Use the `lang` attribute to set the number formatting locale. */
export const Localization = meta.story(() => `
<wa-format-bytes value="12" lang="de"></wa-format-bytes><br />
<wa-format-bytes value="1200" lang="de"></wa-format-bytes><br />
<wa-format-bytes value="1200000" lang="de"></wa-format-bytes><br />
<wa-format-bytes value="1200000000" lang="de"></wa-format-bytes>
`);
