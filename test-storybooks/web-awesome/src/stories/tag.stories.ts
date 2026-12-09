import preview from '../../.storybook/preview';

/**
 * Tags label, categorize, or represent selections with a compact visual marker. Use them for status
 * indicators, filters, or removable chips.
 */
const meta = preview.meta({
  title: 'Components/Tag',
  component: 'wa-tag',
});

export const Default = meta.story(() => `
<wa-tag>Featured</wa-tag>
`);

/** Set the `variant` attribute to match the tag to its meaning. */
export const Variant = meta.story(() => `
<wa-tag variant="brand">Brand</wa-tag>
<wa-tag variant="success">Success</wa-tag>
<wa-tag variant="neutral">Neutral</wa-tag>
<wa-tag variant="warning">Warning</wa-tag>
<wa-tag variant="danger">Danger</wa-tag>
`);

/**
 * Use the `appearance` attribute to change the tag's visual style. The default is `filled-outlined`.
 */
export const Appearance = meta.story(() => `
<div class="wa-stack">
  <p>
    <wa-tag variant="brand" appearance="accent">Accent</wa-tag>
    <wa-tag variant="brand" appearance="filled-outlined"
      >Filled-Outlined</wa-tag
    >
    <wa-tag variant="brand" appearance="filled">Filled</wa-tag>
    <wa-tag variant="brand" appearance="outlined">Outlined</wa-tag>
  </p>
  <p>
    <wa-tag variant="success" appearance="accent">Accent</wa-tag>
    <wa-tag variant="success" appearance="filled-outlined"
      >Filled-Outlined</wa-tag
    >
    <wa-tag variant="success" appearance="filled">Filled</wa-tag>
    <wa-tag variant="success" appearance="outlined">Outlined</wa-tag>
  </p>
  <p>
    <wa-tag variant="neutral" appearance="accent">Accent</wa-tag>
    <wa-tag variant="neutral" appearance="filled-outlined"
      >Filled-Outlined</wa-tag
    >
    <wa-tag variant="neutral" appearance="filled">Filled</wa-tag>
    <wa-tag variant="neutral" appearance="outlined">Outlined</wa-tag>
  </p>
  <p>
    <wa-tag variant="warning" appearance="accent">Accent</wa-tag>
    <wa-tag variant="warning" appearance="filled-outlined"
      >Filled-Outlined</wa-tag
    >
    <wa-tag variant="warning" appearance="filled">Filled</wa-tag>
    <wa-tag variant="warning" appearance="outlined">Outlined</wa-tag>
  </p>
  <p>
    <wa-tag variant="danger" appearance="accent">Accent</wa-tag>
    <wa-tag variant="danger" appearance="filled-outlined"
      >Filled-Outlined</wa-tag
    >
    <wa-tag variant="danger" appearance="filled">Filled</wa-tag>
    <wa-tag variant="danger" appearance="outlined">Outlined</wa-tag>
  </p>
</div>
`);

/** Use the `size` attribute to change a tag's size. */
export const Size = meta.story(() => `
<wa-tag size="xs">Extra Small</wa-tag>
<wa-tag size="s">Small</wa-tag>
<wa-tag size="m">Medium</wa-tag>
<wa-tag size="l">Large</wa-tag>
<wa-tag size="xl">Extra Large</wa-tag>
`);

/** Use the `pill` attribute to give tags rounded edges. */
export const Pill = meta.story(() => `
<wa-tag size="xs" pill>Extra Small</wa-tag>
<wa-tag size="s" pill>Small</wa-tag>
<wa-tag size="m" pill>Medium</wa-tag>
<wa-tag size="l" pill>Large</wa-tag>
<wa-tag size="xl" pill>Extra Large</wa-tag>
`);

/**
 * Style a tag with regular CSS. The `<wa-tag>` element is the tag itself, so `background-color`, `border-color`, `border-style`, and `color` go right on it.
 */
export const Customizing = meta.story(() => `
<wa-tag class="brand-tag">Custom Tag</wa-tag>

<style>
  wa-tag.brand-tag {
    background-color: var(--wa-color-brand-fill-quiet);
    border-color: var(--wa-color-brand-border-normal);
    border-style: dashed;
    color: var(--wa-color-brand-on-quiet);
  }
</style>
`);

/**
 * Use the `with-remove` attribute to add a remove button to the tag. The button carries a built-in `Remove` label for assistive technology, and activating it emits the `wa-remove` event so you can handle the removal.
 */
export const Removable = meta.story(() => `
<div class="tags-removable">
  <wa-tag size="xs" with-remove>Extra Small</wa-tag>
  <wa-tag size="s" with-remove>Small</wa-tag>
  <wa-tag size="m" with-remove>Medium</wa-tag>
  <wa-tag size="l" with-remove>Large</wa-tag>
  <wa-tag size="xl" with-remove>Extra Large</wa-tag>
</div>

<script type="module">
  const div = document.querySelector('.tags-removable');

  div.addEventListener('wa-remove', event => {
    const tag = event.target;
    tag.style.opacity = '0';
    setTimeout(() => (tag.style.opacity = '1'), 2000);
  });
</script>

<style>
  .tags-removable wa-tag {
    transition: opacity var(--wa-transition-normal);
  }
</style>
`);
