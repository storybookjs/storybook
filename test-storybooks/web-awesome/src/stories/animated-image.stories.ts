import preview from '../../.storybook/preview';

/**
 * Animated images display GIFs and WEBPs with controls to play and pause them on demand. Use them when you
 * want motion but need to give users control over when it plays.
 *
 * > **Info:** This component uses `<canvas>` to draw freeze frames, so images are subject to [cross-origin restrictions](https://developer.mozilla.org/en-US/docs/Web/HTML/CORS_enabled_image).
 */
const meta = preview.meta({
  title: 'Components/Animated Image',
  component: 'wa-animated-image',
});

export const Default = meta.story(() => `
<wa-animated-image
  src="https://shoelace.style/assets/images/walk.gif"
  alt="Animation of untied shoes walking on pavement"
></wa-animated-image>
`);

/** Both GIF and WEBP images are supported. */
export const ImageFormats = meta.story(() => `
<wa-animated-image
  src="https://shoelace.style/assets/images/tie.webp"
  alt="Animation of a shoe being tied"
></wa-animated-image>
`);

/** To set a custom size, apply a width and/or height to the host element. */
export const WidthHeight = meta.story(() => `
<wa-animated-image
  src="https://shoelace.style/assets/images/walk.gif"
  alt="Animation of untied shoes walking on pavement"
  style="width: 150px; height: 200px"
>
</wa-animated-image>
`);

/**
 * You can change the appearance and location of the control box by targeting the `control-box` part in your styles.
 */
export const CustomizingTheControlBox = meta.story(() => `
<wa-animated-image
  src="https://shoelace.style/assets/images/walk.gif"
  alt="Animation of untied shoes walking on pavement"
  class="animated-image-custom-control-box"
></wa-animated-image>

<style>
  .animated-image-custom-control-box::part(control-box) {
    top: auto;
    right: auto;
    bottom: 1rem;
    left: 1rem;
    background-color: deeppink;
    border: none;
    color: pink;
  }
</style>
`);
