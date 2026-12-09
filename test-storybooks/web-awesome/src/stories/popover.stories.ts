import preview from '../../.storybook/preview';

/**
 * Popovers display contextual content and interactive elements in a floating panel anchored to a trigger. Use
 * them for rich tooltips, menus, or any content that appears on demand without navigating away.
 *
 * Unlike [tooltips](https://webawesome.com/docs/components/tooltip), popovers can contain links, buttons, and form controls. They appear without an overlay and close when you click outside or press [[Escape]]. Only one popover can be open at a time.
 */
const meta = preview.meta({
  title: 'Components/Popover',
  component: 'wa-popover',
});

export const Default = meta.story(() => `
<wa-popover for="popover__overview">
  <div style="display: flex; flex-direction: column; gap: 1rem">
    <p>
      This popover contains interactive content that users can engage with
      directly.
    </p>
    <wa-button appearance="filled" variant="brand" size="s"
      >Take Action</wa-button
    >
  </div>
</wa-popover>

<wa-button appearance="filled" id="popover__overview">Show popover</wa-button>
`);

/**
 * Use `<wa-button>` or `<button>` elements as popover anchors. Connect the popover to its anchor by setting the `for` attribute to match the anchor's `id`.
 *
 * The popover sets the `aria-haspopup="dialog"` and `aria-expanded` attributes on its anchor and keeps them current, so screen readers announce that the anchor opens a popover and whether it's open.
 *
 * > **Warning:** **The anchor must exist in the DOM before the popover connects.**
 * > Otherwise the popover won't attach and you'll see a console warning.
 */
export const Anchor = meta.story(() => `
<wa-button appearance="filled" id="popover__anchor-button"
  >Show Popover</wa-button
>

<wa-popover for="popover__anchor-button">
  I'm anchored to a Web Awesome button.
</wa-popover>

<br /><br />

<button class="wa-filled" id="popover__anchor-native-button">
  Show Popover
</button>

<wa-popover for="popover__anchor-native-button">
  I'm anchored to a native button.
</wa-popover>
`);

/**
 * Popovers show when you click their anchor element. You can also control them programmatically by setting the `open` property to `true` or `false`.
 *
 * Use `data-popover="close"` on any button inside a popover to close it automatically. Closing this way or with [[Escape]] returns focus to the anchor.
 */
export const OpeningClosing = meta.story(() => `
<wa-popover for="popover__opening">
  <p>
    The button below has <code>data-popover="close"</code> so clicking it will
    close the popover.
  </p>
  <wa-button appearance="filled" data-popover="close" variant="brand"
    >Dismiss</wa-button
  >
</wa-popover>

<wa-button appearance="filled" id="popover__opening">Show popover</wa-button>
`);

/**
 * Use the `placement` attribute to set where the popover appears relative to its anchor. The popover will automatically reposition if there isn't enough space in the preferred location. The default placement is `top`.
 */
export const Placement = meta.story(() => `
<div style="display: flex; gap: 1rem; flex-wrap: wrap; align-items: center">
  <wa-button appearance="filled" id="popover__top">Top</wa-button>
  <wa-popover for="popover__top" placement="top">I'm on the top</wa-popover>

  <wa-button appearance="filled" id="popover__bottom">Bottom</wa-button>
  <wa-popover for="popover__bottom" placement="bottom"
    >I'm on the bottom</wa-popover
  >

  <wa-button appearance="filled" id="popover__left">Left</wa-button>
  <wa-popover for="popover__left" placement="left">I'm on the left</wa-popover>

  <wa-button appearance="filled" id="popover__right">Right</wa-button>
  <wa-popover for="popover__right" placement="right"
    >I'm on the right</wa-popover
  >
</div>
`);

/** Use the `distance` attribute to control how far the popover appears from its anchor. */
export const Distance = meta.story(() => `
<div style="display: flex; gap: 1rem; align-items: center">
  <wa-button appearance="filled" id="popover__distance-near">Near</wa-button>
  <wa-popover for="popover__distance-near" distance="0"
    >I'm very close</wa-popover
  >

  <wa-button appearance="filled" id="popover__distance-far">Far</wa-button>
  <wa-popover for="popover__distance-far" distance="30"
    >I'm farther away</wa-popover
  >
</div>
`);

/**
 * Use the `--arrow-size` custom property to change the size of the popover's arrow. To remove it, use the `without-arrow` attribute.
 */
export const ArrowSize = meta.story(() => `
<div style="display: flex; gap: 1rem; align-items: center">
  <wa-button appearance="filled" id="popover__big-arrow">Big arrow</wa-button>
  <wa-popover for="popover__big-arrow" style="--arrow-size: 8px"
    >I have a big arrow</wa-popover
  >

  <wa-button appearance="filled" id="popover__no-arrow">No arrow</wa-button>
  <wa-popover for="popover__no-arrow" without-arrow
    >I don't have an arrow</wa-popover
  >
</div>
`);

/** Use the `--max-width` custom property to control the maximum width of the popover. */
export const MaxWidth = meta.story(() => `
<wa-button appearance="filled" id="popover__max-width">Toggle me</wa-button>
<wa-popover for="popover__max-width" style="--max-width: 160px">
  Popovers will usually grow to be much wider, but this one has a custom max
  width that forces text to wrap.
</wa-popover>
`);

/**
 * Use the [`autofocus`](https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/autofocus) global attribute to move focus to a specific form control when the popover opens.
 */
export const InitialFocus = meta.story(() => `
<wa-popover for="popover__autofocus">
  <div style="display: flex; flex-direction: column; gap: 1rem">
    <wa-textarea
      autofocus
      placeholder="What's on your mind?"
      size="s"
      resize="none"
      rows="2"
    ></wa-textarea>
    <wa-button
      appearance="filled"
      variant="brand"
      size="s"
      data-popover="close"
    >
      Submit
    </wa-button>
  </div>
</wa-popover>

<wa-button appearance="filled" id="popover__autofocus">
  <wa-icon name="comment" slot="start"></wa-icon>
  Feedback
</wa-button>
`);
