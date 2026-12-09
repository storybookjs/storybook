import preview from '../../.storybook/preview';

/**
 * Spinners indicate that an operation is in progress when the duration is unknown. Use them for loading states
 * where a determinate progress bar isn't practical.
 */
const meta = preview.meta({
  title: 'Components/Spinner',
  component: 'wa-spinner',
});

export const Default = meta.story(() => `
<wa-spinner></wa-spinner>
`);

/**
 * Spinners are sized based on the current font size. To change the size, set `font-size` on the spinner itself or on a parent element.
 */
export const Size = meta.story(() => `
<wa-spinner></wa-spinner>
<wa-spinner style="font-size: 2rem"></wa-spinner>
<wa-spinner style="font-size: 3rem"></wa-spinner>
`);

/** Use the `--track-width` custom property to change the thickness of the spinner's track. */
export const TrackWidth = meta.story(() => `
<wa-spinner style="font-size: 50px; --track-width: 10px"></wa-spinner>
`);

/** Use the `--track-color` and `--indicator-color` custom properties to recolor the spinner. */
export const Colors = meta.story(() => `
<wa-spinner
  style="
    font-size: 3rem;
    --indicator-color: var(--wa-color-success-fill-loud);
    --track-color: var(--wa-color-success-fill-quiet);
  "
></wa-spinner>
`);

/** Use the `--speed` custom property to set how long one full rotation takes. */
export const Speed = meta.story(() => `
<wa-spinner style="font-size: 3rem; --speed: 4s"></wa-spinner>
`);
