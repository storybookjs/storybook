import preview from '../../.storybook/preview';

/**
 * Badges draw attention to adjacent content by displaying a status, count, or label. Use them to highlight
 * notifications, categorize items, or flag new activity.
 */
const meta = preview.meta({
  title: 'Components/Badge',
  component: 'wa-badge',
});

export const Default = meta.story(() => `
<wa-badge>New</wa-badge>
`);

/** Set the `variant` attribute to change the badge's variant. */
export const Variant = meta.story(() => `
<wa-badge variant="brand">Brand</wa-badge>
<wa-badge variant="success">Success</wa-badge>
<wa-badge variant="neutral">Neutral</wa-badge>
<wa-badge variant="warning">Warning</wa-badge>
<wa-badge variant="danger">Danger</wa-badge>
`);

/** Use the `appearance` attribute to change the badge's visual appearance. */
export const Appearance = meta.story(() => `
<div style="margin-block-end: 1rem">
  <wa-badge appearance="accent" variant="neutral">Accent</wa-badge>
  <wa-badge appearance="filled-outlined" variant="neutral"
    >Filled-Outlined</wa-badge
  >
  <wa-badge appearance="filled" variant="neutral">Filled</wa-badge>
  <wa-badge appearance="outlined" variant="neutral">Outlined</wa-badge>
</div>
<div style="margin-block-end: 1rem">
  <wa-badge appearance="accent" variant="brand">Accent</wa-badge>
  <wa-badge appearance="filled-outlined" variant="brand"
    >Filled-Outlined</wa-badge
  >
  <wa-badge appearance="filled" variant="brand">Filled</wa-badge>
  <wa-badge appearance="outlined" variant="brand">Outlined</wa-badge>
</div>
<div style="margin-block-end: 1rem">
  <wa-badge appearance="accent" variant="success">Accent</wa-badge>
  <wa-badge appearance="filled-outlined" variant="success"
    >Filled-Outlined</wa-badge
  >
  <wa-badge appearance="filled" variant="success">Filled</wa-badge>
  <wa-badge appearance="outlined" variant="success">Outlined</wa-badge>
</div>
<div style="margin-block-end: 1rem">
  <wa-badge appearance="accent" variant="warning">Accent</wa-badge>
  <wa-badge appearance="filled-outlined" variant="warning"
    >Filled-Outlined</wa-badge
  >
  <wa-badge appearance="filled" variant="warning">Filled</wa-badge>
  <wa-badge appearance="outlined" variant="warning">Outlined</wa-badge>
</div>
<div>
  <wa-badge appearance="accent" variant="danger">Accent</wa-badge>
  <wa-badge appearance="filled-outlined" variant="danger"
    >Filled-Outlined</wa-badge
  >
  <wa-badge appearance="filled" variant="danger">Filled</wa-badge>
  <wa-badge appearance="outlined" variant="danger">Outlined</wa-badge>
</div>
`);

/**
 * Badges are sized relative to the current font size. You can set `font-size` on any badge (or an ancestor element) to change it.
 */
export const Size = meta.story(() => `
<wa-badge variant="brand" style="font-size: var(--wa-font-size-xs)"
  >Extra Small</wa-badge
>
<wa-badge variant="brand" style="font-size: var(--wa-font-size-s)"
  >Small</wa-badge
>
<wa-badge variant="brand" style="font-size: var(--wa-font-size-m)"
  >Medium</wa-badge
>
<wa-badge variant="brand" style="font-size: var(--wa-font-size-l)"
  >Large</wa-badge
>
<wa-badge variant="brand" style="font-size: var(--wa-font-size-xl)"
  >Extra Large</wa-badge
>
`);

/** Use the `pill` attribute to give badges rounded edges. */
export const Pill = meta.story(() => `
<wa-badge variant="brand" pill>Brand</wa-badge>
<wa-badge variant="success" pill>Success</wa-badge>
<wa-badge variant="neutral" pill>Neutral</wa-badge>
<wa-badge variant="warning" pill>Warning</wa-badge>
<wa-badge variant="danger" pill>Danger</wa-badge>
`);

/**
 * Use the `attention` attribute to draw attention to the badge with a subtle animation. Supported effects are `bounce`, `pulse` and `none`.
 */
export const DrawingAttention = meta.story(() => `
<div class="badge-attention">
  <wa-badge variant="brand" attention="pulse" pill>1</wa-badge>
  <wa-badge variant="success" attention="pulse" pill>1</wa-badge>
  <wa-badge variant="neutral" attention="pulse" pill>1</wa-badge>
  <wa-badge variant="warning" attention="pulse" pill>1</wa-badge>
  <wa-badge variant="danger" attention="pulse" pill>1</wa-badge>
</div>

<div class="badge-attention">
  <wa-badge variant="brand" attention="bounce" pill>1</wa-badge>
  <wa-badge variant="success" attention="bounce" pill>1</wa-badge>
  <wa-badge variant="neutral" attention="bounce" pill>1</wa-badge>
  <wa-badge variant="warning" attention="bounce" pill>1</wa-badge>
  <wa-badge variant="danger" attention="bounce" pill>1</wa-badge>
</div>

<style>
  .badge-attention {
    margin-block-end: var(--wa-space-m);

    wa-badge:not(:last-of-type) {
      margin-right: 1rem;
    }
  }
</style>
`);

/**
 * Set the `--pulse-color` custom property to color the pulse independently of the badge's variant.
 */
export const DrawingAttention2 = meta.story(() => `
<wa-badge
  variant="neutral"
  attention="pulse"
  pill
  style="--pulse-color: var(--wa-color-brand-fill-loud)"
  >1</wa-badge
>
`);

/**
 * Use the `start` and `end` slots to add presentational elements like `<wa-icon>` alongside the badge's label.
 */
export const StartEndDecorations = meta.story(() => `
<wa-badge>
  <wa-icon slot="start" name="seedling"></wa-icon>
  Start
</wa-badge>
<wa-badge>
  <wa-icon slot="end" name="tree"></wa-icon>
  End
</wa-badge>
<wa-badge>
  <wa-icon slot="start" name="cow"></wa-icon>
  <wa-icon slot="end" name="meteor"></wa-icon>
  Both
</wa-badge>
`);

/**
 * One of the most common use cases for badges is attaching them to buttons. To make this easier, badges will be automatically positioned at the top-right when they're a child of a button.
 */
export const WithButtons = meta.story(() => `
<wa-button appearance="filled">
  Requests
  <wa-badge pill>30</wa-badge>
</wa-button>

<wa-button appearance="filled" style="margin-inline-start: 1rem">
  Warnings
  <wa-badge variant="warning" pill>8</wa-badge>
</wa-button>

<wa-button appearance="filled" style="margin-inline-start: 1rem">
  Errors
  <wa-badge variant="danger" pill>6</wa-badge>
</wa-button>
`);
