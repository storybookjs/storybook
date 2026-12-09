import preview from '../../.storybook/preview';

/**
 * Icons are scalable vector symbols that represent actions, content, or status throughout your application.
 * They support Font Awesome and custom icon libraries with animation presets.
 *
 * Web Awesome comes bundled with over 2,000 free icons courtesy of [Font Awesome](https://fontawesome.com/). These icons are part of the `default` icon library. Font Awesome Pro users can unlock additional [icon families](#family-and-variant). Or, if you prefer, you can register your own [custom icon library](#third-party-icon-libraries).
 *
 *
 * <wa-callout variant="brand">
 *   <wa-icon slot="icon" family="brands" name="font-awesome"></wa-icon>
 *   Not sure which icon to use?
 *   <a href="https://fontawesome.com/search?o=r&m=free&f=brands%2Cclassic" target="_blank">Find the perfect icon over at Font Awesome!</a>
 * </wa-callout>
 */
const meta = preview.meta({
  title: 'Components/Icon',
  component: 'wa-icon',
});

export const Default = meta.story(() => `
<div class="icon-rebuses" style="font-size: 2em">
  <!-- Catfish -->
  <wa-icon name="cat"></wa-icon>
  <wa-icon name="fish"></wa-icon>

  <!-- Brainstorm -->
  <wa-icon name="brain"></wa-icon>
  <wa-icon name="cloud-bolt"></wa-icon>

  <!-- Bookworm -->
  <wa-icon name="book"></wa-icon>
  <wa-icon name="worm"></wa-icon>

  <!-- Moonwalk -->
  <wa-icon name="moon"></wa-icon>
  <wa-icon name="person-walking"></wa-icon>
</div>

<style>
  /* Space between each rebus pair: trailing margin on every 2nd icon */
  .icon-rebuses wa-icon:nth-of-type(2n):not(:last-of-type) {
    margin-inline-end: var(--wa-space-m);
  }
</style>
`);

/**
 * Icons are sized relative to the current font size. To change their size, set the `font-size` property on the icon itself or on a parent element — drag the slider to see it in action.
 */
export const Size = meta.story(() => `
<div class="icon-sizing">
  <div class="wa-cluster icon-sizing-preview" style="font-size: 2rem">
    <wa-icon name="bell"></wa-icon>
    <wa-icon name="heart"></wa-icon>
    <wa-icon name="image"></wa-icon>
    <wa-icon name="microphone"></wa-icon>
    <wa-icon name="search"></wa-icon>
    <wa-icon name="star"></wa-icon>
  </div>

  <wa-divider></wa-divider>

  <wa-slider label="Font size" min="0" max="4" value="2" with-markers>
    <span slot="reference">1rem</span>
    <span slot="reference">1.5rem</span>
    <span slot="reference">2rem</span>
    <span slot="reference">3rem</span>
    <span slot="reference">4rem</span>
  </wa-slider>
</div>

<style>
  .icon-sizing-preview {
    min-height: 6rem;
    align-items: center;
    justify-content: center;
    margin-block-end: 1.5rem;
  }
</style>

<script type="module">
  (() => {
    const container = document.querySelector('.icon-sizing');
    const preview = container.querySelector('.icon-sizing-preview');
    const slider = container.querySelector('wa-slider');
    const sizes = ['1rem', '1.5rem', '2rem', '3rem', '4rem'];
    slider.addEventListener(
      'input',
      () => (preview.style.fontSize = sizes[slider.value]),
    );
  })();
</script>
`);

/**
 * Icons inherit their color from the current text color. Thus, you can set the `color` property on the `<wa-icon>` element or an ancestor to change the color.
 */
export const Color = meta.story(() => `
<div class="wa-cluster" style="font-size: 1.5em">
  <wa-icon name="heart" style="color: salmon"></wa-icon>
  <wa-icon name="fire" style="color: coral"></wa-icon>
  <wa-icon name="sun" style="color: gold"></wa-icon>
  <wa-icon name="leaf" style="color: mediumseagreen"></wa-icon>
  <wa-icon name="cloud-showers-heavy" style="color: steelblue"></wa-icon>
  <wa-icon name="hat-wizard" style="color: mediumpurple"></wa-icon>
</div>
`);

/**
 * The _canvas_ is the box an icon sits in. Choose one of four mutually exclusive modes with the `canvas` attribute (the default is `fixed`). It mirrors [Font Awesome's icon canvas](https://docs.fontawesome.com/web/style/icon-canvas/) and scales with `font-size`, independent of [sizing](#size). The tinted box below shows each canvas's extent.
 *
 * <table>
 *   <thead>
 *     <tr>
 *       <th>Canvas</th>
 *       <th>Box</th>
 *       <th>Best For</th>
 *       <th>Example</th>
 *     </tr>
 *   </thead>
 *   <tbody>
 *     <tr>
 *       <td>
 *         <span class="wa-cluster wa-flex-nowrap wa-gap-3xs">
 *           <code>fixed</code>
 *           <wa-badge appearance="outlined" variant="neutral" pill style="font-size: var(--wa-font-size-2xs);">default</wa-badge>
 *         </span>
 *       </td>
 *       <td><code>1.25 × 1em</code></td>
 *       <td>Aligning icons in lists, menus, and toolbars</td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row" style="font-size: 1.75em; align-items: center; justify-content: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;bookmark&quot;></wa-icon>"><wa-icon name="bookmark" style="background: var(--wa-color-brand-fill-quiet); border: var(--wa-border-width-s) dashed var(--wa-color-brand-border-loud);"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *     <tr>
 *       <td><code>auto</code></td>
 *       <td><code>auto × 1em</code></td>
 *       <td>Matching the icon's natural width</td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row" style="font-size: 1.75em; align-items: center; justify-content: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;bookmark&quot; canvas=&quot;auto&quot;></wa-icon>"><wa-icon name="bookmark" canvas="auto" style="background: var(--wa-color-brand-fill-quiet); border: var(--wa-border-width-s) dashed var(--wa-color-brand-border-loud);"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *     <tr>
 *       <td><code>square</code></td>
 *       <td><code>1.25 × 1.25em</code></td>
 *       <td>Standalone icons on a square footprint</td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row" style="font-size: 1.75em; align-items: center; justify-content: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;bookmark&quot; canvas=&quot;square&quot;></wa-icon>"><wa-icon name="bookmark" canvas="square" style="background: var(--wa-color-brand-fill-quiet); border: var(--wa-border-width-s) dashed var(--wa-color-brand-border-loud);"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *     <tr>
 *       <td><code>roomy</code></td>
 *       <td><code>1.5 × 1.5em</code></td>
 *       <td>Standalone icons that need more breathing room</td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row" style="font-size: 1.75em; align-items: center; justify-content: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;bookmark&quot; canvas=&quot;roomy&quot;></wa-icon>"><wa-icon name="bookmark" canvas="roomy" style="background: var(--wa-color-brand-fill-quiet); border: var(--wa-border-width-s) dashed var(--wa-color-brand-border-loud);"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *   </tbody>
 * </table>
 */
export const Canvas = meta.story(() => `
<div class="canvas-demo">
  <div class="canvas-demo-preview wa-cluster">
    <wa-icon
      name="ruler-horizontal"
      style="
        background: var(--wa-color-brand-fill-quiet);
        border: var(--wa-border-width-s) dashed
          var(--wa-color-brand-border-loud);
      "
    ></wa-icon>
    <wa-icon
      name="image"
      style="
        background: var(--wa-color-brand-fill-quiet);
        border: var(--wa-border-width-s) dashed
          var(--wa-color-brand-border-loud);
      "
    ></wa-icon>
    <wa-icon
      name="face-smile"
      style="
        background: var(--wa-color-brand-fill-quiet);
        border: var(--wa-border-width-s) dashed
          var(--wa-color-brand-border-loud);
      "
    ></wa-icon>
    <wa-icon
      name="file"
      style="
        background: var(--wa-color-brand-fill-quiet);
        border: var(--wa-border-width-s) dashed
          var(--wa-color-brand-border-loud);
      "
    ></wa-icon>
    <wa-icon
      name="ruler-vertical"
      style="
        background: var(--wa-color-brand-fill-quiet);
        border: var(--wa-border-width-s) dashed
          var(--wa-color-brand-border-loud);
      "
    ></wa-icon>
  </div>

  <wa-divider></wa-divider>

  <div class="wa-cluster wa-gap-xl" style="align-items: start">
    <wa-select label="Canvas" name="canvas" value="fixed">
      <wa-option value="fixed">fixed</wa-option>
      <wa-option value="auto">auto</wa-option>
      <wa-option value="square">square</wa-option>
      <wa-option value="roomy">roomy</wa-option>
    </wa-select>
    <wa-slider
      label="Size"
      min="0"
      max="4"
      value="2"
      with-markers
      style="flex: 1 1 14rem"
    >
      <span slot="reference">1.5rem</span>
      <span slot="reference">2rem</span>
      <span slot="reference">3rem</span>
      <span slot="reference">4rem</span>
      <span slot="reference">5rem</span>
    </wa-slider>
  </div>
</div>

<style>
  .canvas-demo-preview {
    margin-block-end: 1.5rem;
    font-size: 3rem;
  }
</style>

<script type="module">
  (() => {
    const demo = document.querySelector('.canvas-demo');
    const preview = demo.querySelector('.canvas-demo-preview');
    const icons = preview.querySelectorAll('wa-icon');
    const sizes = ['1.5rem', '2rem', '3rem', '4rem', '5rem'];

    demo
      .querySelector('wa-select[name="canvas"]')
      .addEventListener('change', event => {
        icons.forEach(icon => (icon.canvas = event.target.value));
      });
    demo.querySelector('wa-slider').addEventListener('input', event => {
      preview.style.fontSize = sizes[event.target.value];
    });
  })();
</script>
`);

/**
 * Web Awesome supports [Font Awesome's rotation and flip utilities](https://docs.fontawesome.com/web/style/rotate/) for adjusting icon orientation. Use the `rotate` attribute to turn an icon by **any** number of degrees — not just the quarter-turns below — and the `flip` attribute to mirror it across the `x`, `y`, or `both` axes.
 *
 * <table>
 *   <thead>
 *     <tr>
 *       <th>Attribute</th>
 *       <th>Value</th>
 *       <th>Preview</th>
 *     </tr>
 *   </thead>
 *   <tbody>
 *     <tr>
 *       <td><code>rotate</code></td>
 *       <td><code>90</code></td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row wa-gap-s" style="font-size: 1.5em; align-items: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;paper-plane&quot; rotate=&quot;90&quot;></wa-icon>"><wa-icon name="paper-plane" rotate="90"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;car-side&quot; rotate=&quot;90&quot;></wa-icon>"><wa-icon name="car-side" rotate="90"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;fish&quot; rotate=&quot;90&quot;></wa-icon>"><wa-icon name="fish" rotate="90"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;sailboat&quot; rotate=&quot;90&quot;></wa-icon>"><wa-icon name="sailboat" rotate="90"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *     <tr>
 *       <td><code>rotate</code></td>
 *       <td><code>180</code></td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row wa-gap-s" style="font-size: 1.5em; align-items: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;paper-plane&quot; rotate=&quot;180&quot;></wa-icon>"><wa-icon name="paper-plane" rotate="180"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;car-side&quot; rotate=&quot;180&quot;></wa-icon>"><wa-icon name="car-side" rotate="180"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;fish&quot; rotate=&quot;180&quot;></wa-icon>"><wa-icon name="fish" rotate="180"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;sailboat&quot; rotate=&quot;180&quot;></wa-icon>"><wa-icon name="sailboat" rotate="180"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *     <tr>
 *       <td><code>rotate</code></td>
 *       <td><code>270</code></td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row wa-gap-s" style="font-size: 1.5em; align-items: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;paper-plane&quot; rotate=&quot;270&quot;></wa-icon>"><wa-icon name="paper-plane" rotate="270"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;car-side&quot; rotate=&quot;270&quot;></wa-icon>"><wa-icon name="car-side" rotate="270"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;fish&quot; rotate=&quot;270&quot;></wa-icon>"><wa-icon name="fish" rotate="270"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;sailboat&quot; rotate=&quot;270&quot;></wa-icon>"><wa-icon name="sailboat" rotate="270"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *     <tr>
 *       <td><code>flip</code></td>
 *       <td><code>x</code></td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row wa-gap-s" style="font-size: 1.5em; align-items: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;paper-plane&quot; flip=&quot;x&quot;></wa-icon>"><wa-icon name="paper-plane" flip="x"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;car-side&quot; flip=&quot;x&quot;></wa-icon>"><wa-icon name="car-side" flip="x"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;fish&quot; flip=&quot;x&quot;></wa-icon>"><wa-icon name="fish" flip="x"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;sailboat&quot; flip=&quot;x&quot;></wa-icon>"><wa-icon name="sailboat" flip="x"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *     <tr>
 *       <td><code>flip</code></td>
 *       <td><code>y</code></td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row wa-gap-s" style="font-size: 1.5em; align-items: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;paper-plane&quot; flip=&quot;y&quot;></wa-icon>"><wa-icon name="paper-plane" flip="y"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;car-side&quot; flip=&quot;y&quot;></wa-icon>"><wa-icon name="car-side" flip="y"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;fish&quot; flip=&quot;y&quot;></wa-icon>"><wa-icon name="fish" flip="y"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;sailboat&quot; flip=&quot;y&quot;></wa-icon>"><wa-icon name="sailboat" flip="y"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *     <tr>
 *       <td><code>flip</code></td>
 *       <td><code>both</code></td>
 *       <td>
 *         <div class="wa-cluster icon-copy-row wa-gap-s" style="font-size: 1.5em; align-items: center;">
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;paper-plane&quot; flip=&quot;both&quot;></wa-icon>"><wa-icon name="paper-plane" flip="both"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;car-side&quot; flip=&quot;both&quot;></wa-icon>"><wa-icon name="car-side" flip="both"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;fish&quot; flip=&quot;both&quot;></wa-icon>"><wa-icon name="fish" flip="both"></wa-icon></wa-copy-button>
 *           <wa-copy-button copy-label="Copy code" value="<wa-icon name=&quot;sailboat&quot; flip=&quot;both&quot;></wa-icon>"><wa-icon name="sailboat" flip="both"></wa-icon></wa-copy-button>
 *         </div>
 *       </td>
 *     </tr>
 *   </tbody>
 * </table>
 *
 * Rotate by any angle — and combine `rotate` and `flip` on the same icon:
 */
export const RotatingFlipping = meta.story(() => `
<wa-icon name="snowboarding" style="font-size: 2em"></wa-icon>
<wa-icon name="snowboarding" rotate="45" style="font-size: 2em"></wa-icon>
<wa-icon name="snowboarding" rotate="135" style="font-size: 2em"></wa-icon>
<wa-icon name="snowboarding" rotate="270" style="font-size: 2em"></wa-icon>
<wa-icon name="snowboarding" flip="both" style="font-size: 2em"></wa-icon>
<wa-icon
  name="snowboarding"
  rotate="45"
  flip="x"
  style="font-size: 2em"
></wa-icon>
`);

/**
 * Use the `beat` animation to scale an icon up or down. This is useful for grabbing attention or for use with health/heart-centric icons.
 */
export const Beat = meta.story(() => `
<wa-icon
  name="heart"
  animation="beat"
  label="Beating Heart"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="circle-plus"
  animation="beat"
  label="Beating Circle Plus"
  style="font-size: 2em"
></wa-icon>
<!-- Use --beat-scale to control how far it grows -->
<wa-icon
  name="face-grin-hearts"
  animation="beat"
  label="Beating Smiley"
  style="font-size: 2em; --beat-scale: 1.5"
></wa-icon>
`);

/**
 * Use the `fade` animation to fade an icon in and out visually to grab attention in a subtle (or not so subtle) way.
 */
export const Fade = meta.story(() => `
<wa-icon
  name="triangle-exclamation"
  animation="fade"
  label="Fading Warning"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="skull-crossbones"
  animation="fade"
  label="Fading Danger"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="cloud-arrow-down"
  animation="fade"
  label="Fading Download"
  style="font-size: 2em"
></wa-icon>
<!-- Use --fade-opacity to set how faint it fades (and --animation-duration the pace) -->
<wa-icon
  name="i-cursor"
  animation="fade"
  label="Fading Cursor"
  style="font-size: 2em; --animation-duration: 2s; --fade-opacity: 0.6"
></wa-icon>
`);

/**
 * Use the `beat-fade` animation to grab attention by visually scaling and pulsing an icon in and out.
 */
export const BeatFade = meta.story(() => `
<wa-icon
  name="person-digging"
  animation="beat-fade"
  label="Beat-Fading Construction"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="circle-exclamation"
  animation="beat-fade"
  label="Beat-Fading Alert"
  style="font-size: 2em"
></wa-icon>
<!-- Stronger pulse: lower --beat-fade-opacity, higher --beat-fade-scale -->
<wa-icon
  name="square-exclamation"
  animation="beat-fade"
  label="Beat-Fading Alert"
  style="font-size: 2em; --beat-fade-opacity: 0.1; --beat-fade-scale: 1.25"
></wa-icon>
<!-- Subtler pulse -->
<wa-icon
  name="circle-info"
  animation="beat-fade"
  label="Beat-Fading Info"
  style="font-size: 2em; --beat-fade-opacity: 0.67; --beat-fade-scale: 1.075"
></wa-icon>
`);

/** Use the `bounce` animation to grab attention by visually bouncing an icon up and down. */
export const Bounce = meta.story(() => `
<wa-icon
  name="volleyball"
  animation="bounce"
  label="Bouncing Volleyball"
  style="font-size: 2em"
></wa-icon>

<!-- bounce with extra rebound and "squish" on landing -->
<wa-icon
  name="basketball"
  animation="bounce"
  label="Bouncing Basketball"
  style="
    font-size: 2em;
    --bounce-land-scale-x: 1.2;
    --bounce-land-scale-y: 0.8;
    --bounce-rebound: 5px;
  "
></wa-icon>

<!-- bounce animation with no "squish" -->
<wa-icon
  name="frog"
  animation="bounce"
  label="Bouncing Frog"
  style="
    font-size: 2em;
    --bounce-start-scale-x: 1;
    --bounce-start-scale-y: 1;
    --bounce-jump-scale-x: 1;
    --bounce-jump-scale-y: 1;
    --bounce-land-scale-x: 1;
    --bounce-land-scale-y: 1;
  "
></wa-icon>

<!-- bounce animation with no "squish" or "rebound" -->
<wa-icon
  name="envelope"
  animation="bounce"
  label="Bouncing Envelope"
  style="
    font-size: 2em;
    --bounce-start-scale-x: 1;
    --bounce-start-scale-y: 1;
    --bounce-jump-scale-x: 1;
    --bounce-jump-scale-y: 1;
    --bounce-land-scale-x: 1;
    --bounce-land-scale-y: 1;
    --bounce-rebound: 0;
  "
></wa-icon>
`);

/**
 * Use the `flip` animation to rotate an icon in 3D space. By default, flip rotates an icon about the Y axis 180 degrees. Flipping is helpful for transitions, processing states, or for using physical objects that one flips in the real world.
 */
export const Flip = meta.story(() => `
<wa-icon
  name="compact-disc"
  animation="flip"
  label="Flipping Compact Disc"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="camera-rotate"
  animation="flip"
  label="Flipping Camera Rotate"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="compact-disc"
  animation="flip"
  label="Flipping Disc"
  style="font-size: 2em"
></wa-icon>
<!-- Set the flip axis with --flip-x / --flip-y -->
<wa-icon
  name="scroll"
  animation="flip"
  label="Flipping Scroll"
  style="font-size: 2em; --flip-x: 1; --flip-y: 0"
></wa-icon>
<!-- Slow it down with --animation-duration -->
<wa-icon
  name="money-check-dollar"
  animation="flip"
  label="Flipping Money Check Dollar"
  style="font-size: 2em; --animation-duration: 3s"
></wa-icon>
`);

/**
 * Use the `flip-360` animation to flip an icon all the way around in one smooth rotation — an extension of `flip` that gives it some extra oomph. It shares the same `--flip-x`, `--flip-y`, and `--flip-z` axis properties, plus `--flip-angle`, `--flip-anticipation-scale`, and `--flip-overshoot`.
 */
export const Flip360 = meta.story(() => `
<wa-icon
  name="compact-disc"
  animation="flip-360"
  label="Flipping Compact Disc"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="camera-rotate"
  animation="flip-360"
  label="Flipping Camera Rotate"
  style="font-size: 2em"
></wa-icon>
<!-- Set the flip axis with --flip-x / --flip-y -->
<wa-icon
  name="scroll"
  animation="flip-360"
  label="Flipping Scroll"
  style="font-size: 2em; --flip-x: 1; --flip-y: 0"
></wa-icon>
<!-- Slow it down with --animation-duration -->
<wa-icon
  name="compact-disc"
  animation="flip-360"
  label="Flipping Compact Disc"
  style="font-size: 2em; --animation-duration: 3s"
></wa-icon>
`);

/**
 * Use the `shake` animation to grab attention or note that something is not allowed by shaking an icon back and forth.
 */
export const Shake = meta.story(() => `
<wa-icon
  name="bell"
  animation="shake"
  label="Shaking Bell"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="lock"
  animation="shake"
  label="Shaking Lock"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="stopwatch"
  animation="shake"
  label="Shaking Stopwatch"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="bomb"
  animation="shake"
  label="Shaking Bomb"
  style="font-size: 2em"
></wa-icon>
`);

/**
 * Use the `spin` animation to get any icon to rotate, and use `spin-pulse` to have it rotate with eight steps. Use `spin-reverse` to rotate counter-clockwise. This works especially well with `spinner` and everything in the spinner icons category.
 */
export const Spin = meta.story(() => `
<wa-icon
  name="sync"
  animation="spin"
  label="Spinning Sync"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="circle-notch"
  animation="spin"
  label="Spinning Circle Notch"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="cog"
  animation="spin"
  label="Spinning Cog"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="cog"
  animation="spin-reverse"
  label="Reverse Spinning Cog"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="spinner"
  animation="spin-pulse"
  label="Pulse Spinning Spinner"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="spinner"
  animation="spin-pulse"
  label="Pulse Spinning Spinner"
  style="font-size: 2em; --animation-direction: reverse"
></wa-icon>

<!-- spin a set number of times, then stop -->
<wa-icon
  name="compact-disc"
  animation="spin"
  label="Spinning Compact Disc"
  style="
    font-size: 2em;
    --animation-duration: 3s;
    --animation-iteration-count: 5;
    --animation-timing: ease-in-out;
  "
></wa-icon>
`);

/**
 * Use `spin-snap` to rotate in distinct steps with a pause on each, like a clock's second hand. `spin-snap-4` stops at four positions and `spin-snap-8` at eight. Unlike `spin-pulse` — a continuous eight-step rotation — the snap animations ease into each stop. Add `--animation-direction: reverse` to any of them to run counter-clockwise.
 */
export const SpinSnap = meta.story(() => `
<wa-icon
  name="gear"
  animation="spin-snap"
  label="Snapping Gear"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="gear"
  animation="spin-snap-4"
  label="Snapping Gear, four stops"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="gear"
  animation="spin-snap-8"
  label="Snapping Gear, eight stops"
  style="font-size: 2em"
></wa-icon>
<!-- Add --animation-direction: reverse to run counter-clockwise -->
<wa-icon
  name="gear"
  animation="spin-snap"
  label="Snapping Gear, reversed"
  style="font-size: 2em; --animation-direction: reverse"
></wa-icon>
`);

/**
 * Use the `buzz` animation for a fast, tight vibration with rapid decay — quick attention without being loud, like a phone buzzing on a table or an expiring timer. Set `--buzz-distance` to control how far it travels.
 */
export const Buzz = meta.story(() => `
<wa-icon
  name="bell"
  animation="buzz"
  label="Buzzing Bell"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="mobile"
  animation="buzz"
  label="Buzzing Phone"
  style="font-size: 2em"
></wa-icon>
<!-- Use --buzz-distance to control how far it travels -->
<wa-icon
  name="triangle-exclamation"
  animation="buzz"
  label="Buzzing Warning"
  style="font-size: 2em; --buzz-distance: 9px"
></wa-icon>
`);

/**
 * Use the `float` animation for a slow, drifting motion — great for empty states, subtle attention, and adding a bit of playful lightness. Adjust `--float-height`, `--float-drift`, and `--float-tilt` to shape the motion.
 */
export const Float = meta.story(() => `
<wa-icon
  name="feather"
  animation="float"
  label="Floating Feather"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="ghost"
  animation="float"
  label="Floating Ghost"
  style="font-size: 2em"
></wa-icon>
<!-- Use --float-height to control the rise (and --animation-duration the pace) -->
<wa-icon
  name="feather"
  animation="float"
  label="Floating Feather"
  style="font-size: 2em; --animation-duration: 2s; --float-height: 0.5em"
></wa-icon>
`);

/**
 * Use the `jello` animation for a playful jiggle — great for calling attention to something new, fun, or interactive. Set `--jello-scale-x` and `--jello-scale-y` to control how far it deforms.
 */
export const Jello = meta.story(() => `
<wa-icon
  name="cube"
  animation="jello"
  label="Jiggling Cube"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="droplet"
  animation="jello"
  label="Jiggling Droplet"
  style="font-size: 2em"
></wa-icon>
<!-- Use --jello-scale-x to control how far it stretches -->
<wa-icon
  name="star"
  animation="jello"
  label="Jiggling Star"
  style="font-size: 2em; --animation-duration: 2s; --jello-scale-x: 1.3"
></wa-icon>
`);

/**
 * Use the `swing` animation for a subtle dangle with a slow decay — great for things that physically dangle, like keys or a price tag. Set `--swing-angle` to control the peak rotation.
 */
export const Swing = meta.story(() => `
<wa-icon
  name="bell"
  animation="swing"
  label="Swinging Bell"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="key"
  animation="swing"
  label="Swinging Key"
  style="font-size: 2em"
></wa-icon>
<!-- Use --swing-angle to control the peak rotation -->
<wa-icon
  name="tag"
  animation="swing"
  label="Swinging Tag"
  style="font-size: 2em; --animation-duration: 2s; --swing-angle: 45deg"
></wa-icon>
`);

/**
 * Use the `wag` animation, a cousin of `swing`, for a bottom-anchored wag — the top of the icon sways back and forth with a slow decay. Set `--wag-angle` to control the peak rotation.
 */
export const Wag = meta.story(() => `
<wa-icon
  name="hand-pointer"
  animation="wag"
  label="Wagging Pointer"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="hand-point-up"
  animation="wag"
  label="Wagging Finger"
  style="font-size: 2em"
></wa-icon>
<!-- Use --wag-angle to control the peak rotation -->
<wa-icon
  name="hand-point-right"
  animation="wag"
  label="Wagging Finger"
  style="font-size: 2em; --animation-duration: 2s; --wag-angle: 45deg"
></wa-icon>
`);

/**
 * Duotone icons render on two layers — a primary and a secondary — that you can recolor and fade independently. By default both layers use `currentColor`, with the secondary layer at 40% opacity. These properties don't inherit, so set them directly on the icon.
 *
 * | Property              | Description                                              | Default        |
 * | --------------------- | -------------------------------------------------------- | -------------- |
 * | `--primary-color`     | Color of the primary (foreground) layer                  | `currentColor` |
 * | `--secondary-color`   | Color of the secondary (background) layer                | `currentColor` |
 * | `--primary-opacity`   | Opacity of the primary layer                             | `1`            |
 * | `--secondary-opacity` | Opacity of the secondary layer                           | `0.4`          |
 * | `swap-opacity`        | Attribute that swaps the primary and secondary opacities | `false`        |
 */
export const Duotone = meta.story(() => `
<div class="duotone-demo">
  <div class="duotone-demo-preview wa-cluster">
    <wa-icon family="duotone" name="palette" label="Palette"></wa-icon>
    <wa-icon family="duotone" name="crow" label="Crow"></wa-icon>
    <wa-icon family="duotone" name="campfire" label="Campfire"></wa-icon>
    <wa-icon family="duotone" name="cloud-sun" label="Cloud and sun"></wa-icon>
    <wa-icon family="duotone" name="bell" label="Bell"></wa-icon>
  </div>

  <wa-divider></wa-divider>

  <div class="wa-cluster wa-gap-xl duotone-demo-controls">
    <wa-color-picker label="Primary color"></wa-color-picker>
    <wa-color-picker label="Secondary color"></wa-color-picker>
    <wa-slider
      label="Primary opacity"
      min="0"
      max="1"
      step="0.1"
      value="1"
    ></wa-slider>
    <wa-slider
      label="Secondary opacity"
      min="0"
      max="1"
      step="0.1"
      value="0.4"
    ></wa-slider>
  </div>
</div>

<style>
  .duotone-demo-preview {
    justify-content: center;
    font-size: 3rem;
    min-height: 6rem;
    margin-block-end: 1.5rem;
  }
  .duotone-demo-controls {
    align-items: end;
  }
  .duotone-demo-controls wa-slider {
    flex: 1 1 10rem;
  }
</style>

<script type="module">
  (() => {
    const demo = document.querySelector('.duotone-demo');
    const icons = demo.querySelectorAll('.duotone-demo-preview wa-icon');
    const [primary, secondary] = demo.querySelectorAll('wa-color-picker');
    const [primaryOpacity, secondaryOpacity] =
      demo.querySelectorAll('wa-slider');

    // Until the user picks a color, each layer stays on its default currentColor so it tracks
    // the color scheme. Opacity changes must not pin a color, or the icons freeze on toggle.
    let hasPrimaryColor = false;
    let hasSecondaryColor = false;

    const applyOpacity = () => {
      icons.forEach(icon => {
        icon.style.setProperty('--primary-opacity', primaryOpacity.value);
        icon.style.setProperty('--secondary-opacity', secondaryOpacity.value);
      });
    };

    primary.addEventListener('input', () => {
      hasPrimaryColor = true;
      icons.forEach(icon =>
        icon.style.setProperty('--primary-color', primary.value),
      );
    });
    secondary.addEventListener('input', () => {
      hasSecondaryColor = true;
      icons.forEach(icon =>
        icon.style.setProperty('--secondary-color', secondary.value),
      );
    });
    primaryOpacity.addEventListener('input', applyOpacity);
    secondaryOpacity.addEventListener('input', applyOpacity);

    // Keep the unedited color pickers showing the page's text color so their swatches match the
    // icons' default currentColor — and re-probe when the scheme changes so they don't go stale.
    const syncColorDefaults = () => {
      const probe = document.createElement('span');
      demo.appendChild(probe);
      const textColor = getComputedStyle(probe).color;
      probe.remove();
      if (!hasPrimaryColor) primary.value = textColor;
      if (!hasSecondaryColor) secondary.value = textColor;
    };

    customElements.whenDefined('wa-color-picker').then(syncColorDefaults);
    document.addEventListener('color-scheme-settled', syncColorDefaults);
    const preview = demo.closest('.code-example-preview');
    if (preview) {
      new MutationObserver(syncColorDefaults).observe(preview, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }
  })();
</script>
`);

/**
 * For duotone icons, you can swap the primary and secondary opacity values using the `swap-opacity` attribute. This is useful when you want to emphasize the secondary layer of the icon.
 */
export const SwapDuotoneOpacity = meta.story(() => `
<div class="wa-stack">
  <div class="wa-cluster" style="font-size: 1.5em">
    <wa-icon family="duotone" name="home"></wa-icon>
    <wa-icon family="duotone" name="user"></wa-icon>
    <wa-icon family="duotone" name="envelope"></wa-icon>
    <wa-icon family="duotone" name="calendar"></wa-icon>
    <span style="font-size: 1rem">Normal</span>
  </div>
  <div class="wa-cluster" style="font-size: 1.5em">
    <wa-icon family="duotone" name="home" swap-opacity></wa-icon>
    <wa-icon family="duotone" name="user" swap-opacity></wa-icon>
    <wa-icon family="duotone" name="envelope" swap-opacity></wa-icon>
    <wa-icon family="duotone" name="calendar" swap-opacity></wa-icon>
    <span style="font-size: 1rem">Swapped Opacity</span>
  </div>
</div>
`);

/**
 * Custom icons can be loaded individually with the `src` attribute. Only SVGs on a local or CORS-enabled endpoint are supported. If you're using more than one custom icon, it might make sense to register a [custom icon library](#third-party-icon-libraries).
 */
export const CustomIcons = meta.story(() => `
<wa-icon
  src="https://shoelace.style/assets/images/shoe.svg"
  style="font-size: 4rem"
></wa-icon>
`);

/**
 * This will register the [Bootstrap Icons](https://icons.getbootstrap.com/) library using the jsDelivr CDN. This library has two families: `regular` and `filled`.
 *
 * Icons in this library are licensed under the [MIT License](https://github.com/twbs/icons/blob/main/LICENSE).
 */
export const BootstrapIcons = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('bootstrap', {
    resolver: (name, family) => {
      const suffix = family === 'filled' ? '-fill' : '';
      return \`https://cdn.jsdelivr.net/npm/bootstrap-icons@1.13.1/icons/\${name}\${suffix}.svg\`;
    },
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="bootstrap" name="backpack"></wa-icon>
  <wa-icon library="bootstrap" name="cup-hot"></wa-icon>
  <wa-icon library="bootstrap" name="envelope-heart"></wa-icon>
  <wa-icon library="bootstrap" name="inboxes"></wa-icon>
  <wa-icon library="bootstrap" name="lamp"></wa-icon>
  <wa-icon library="bootstrap" name="piggy-bank"></wa-icon>
  <br />
  <wa-icon library="bootstrap" family="filled" name="backpack"></wa-icon>
  <wa-icon library="bootstrap" family="filled" name="cup-hot"></wa-icon>
  <wa-icon library="bootstrap" family="filled" name="envelope-heart"></wa-icon>
  <wa-icon library="bootstrap" family="filled" name="inboxes"></wa-icon>
  <wa-icon library="bootstrap" family="filled" name="lamp"></wa-icon>
  <wa-icon library="bootstrap" family="filled" name="piggy-bank"></wa-icon>
</div>
`);

/**
 * This will register the [Boxicons](https://boxicons.com/) library using the jsDelivr CDN. This library has three variations: regular (`bx-*`), solid (`bxs-*`), and logos (`bxl-*`). A mutator function is required to set the SVG's `fill` to `currentColor`.
 *
 * Icons in this library are licensed under the [Creative Commons 4.0 License](https://github.com/atisawd/boxicons#license).
 */
export const Boxicons = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('boxicons', {
    resolver: name => {
      let folder = 'regular';
      if (name.substring(0, 4) === 'bxs-') folder = 'solid';
      if (name.substring(0, 4) === 'bxl-') folder = 'logos';
      return \`https://cdn.jsdelivr.net/npm/boxicons@2.1.4/svg/\${folder}/\${name}.svg\`;
    },
    mutator: svg => svg.setAttribute('fill', 'currentColor'),
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="boxicons" name="bx-bot"></wa-icon>
  <wa-icon library="boxicons" name="bx-cookie"></wa-icon>
  <wa-icon library="boxicons" name="bx-joystick"></wa-icon>
  <wa-icon library="boxicons" name="bx-save"></wa-icon>
  <wa-icon library="boxicons" name="bx-server"></wa-icon>
  <wa-icon library="boxicons" name="bx-wine"></wa-icon>
  <br />
  <wa-icon library="boxicons" name="bxs-bot"></wa-icon>
  <wa-icon library="boxicons" name="bxs-cookie"></wa-icon>
  <wa-icon library="boxicons" name="bxs-joystick"></wa-icon>
  <wa-icon library="boxicons" name="bxs-save"></wa-icon>
  <wa-icon library="boxicons" name="bxs-server"></wa-icon>
  <wa-icon library="boxicons" name="bxs-wine"></wa-icon>
  <br />
  <wa-icon library="boxicons" name="bxl-apple"></wa-icon>
  <wa-icon library="boxicons" name="bxl-chrome"></wa-icon>
  <wa-icon library="boxicons" name="bxl-edge"></wa-icon>
  <wa-icon library="boxicons" name="bxl-firefox"></wa-icon>
  <wa-icon library="boxicons" name="bxl-opera"></wa-icon>
  <wa-icon library="boxicons" name="bxl-microsoft"></wa-icon>
</div>
`);

/**
 * This will register the [Lucide](https://lucide.dev/) icon library using the jsDelivr CDN. This project is a community-maintained fork of the popular [Feather](https://feathericons.com/) icon library.
 *
 * Icons in this library are licensed under the [MIT License](https://github.com/lucide-icons/lucide/blob/master/LICENSE).
 */
export const Lucide = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('lucide', {
    resolver: name =>
      \`https://cdn.jsdelivr.net/npm/lucide-static@1.8.0/icons/\${name}.svg\`,
    mutator: svg =>
      svg.querySelectorAll('path').forEach(path => {
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', 'currentColor');
      }),
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="lucide" name="feather"></wa-icon>
  <wa-icon library="lucide" name="pie-chart"></wa-icon>
  <wa-icon library="lucide" name="settings"></wa-icon>
  <wa-icon library="lucide" name="map-pin"></wa-icon>
  <wa-icon library="lucide" name="printer"></wa-icon>
  <wa-icon library="lucide" name="shopping-cart"></wa-icon>
</div>
`);

/**
 * This will register the [Heroicons](https://heroicons.com/) library using the jsDelivr CDN.
 *
 * Icons in this library are licensed under the [MIT License](https://github.com/tailwindlabs/heroicons/blob/master/LICENSE).
 */
export const Heroicons = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('heroicons', {
    resolver: name =>
      \`https://cdn.jsdelivr.net/npm/heroicons@2.2.0/24/outline/\${name}.svg\`,
    mutator: svg =>
      svg.querySelectorAll('path').forEach(path => {
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', 'currentColor');
      }),
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="heroicons" name="chat-bubble-left"></wa-icon>
  <wa-icon library="heroicons" name="cloud"></wa-icon>
  <wa-icon library="heroicons" name="cog"></wa-icon>
  <wa-icon library="heroicons" name="document-text"></wa-icon>
  <wa-icon library="heroicons" name="gift"></wa-icon>
  <wa-icon library="heroicons" name="speaker-wave"></wa-icon>
</div>
`);

/**
 * This will register the [Iconoir](https://iconoir.com/) library using the jsDelivr CDN.
 *
 * Icons in this library are licensed under the [MIT License](https://github.com/lucaburgio/iconoir/blob/master/LICENSE).
 */
export const Iconoir = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('iconoir', {
    resolver: (name, family) => {
      return \`https://cdn.jsdelivr.net/npm/iconoir@7.11.0/icons/regular/\${name}.svg\`;
    },
    mutator: svg =>
      svg.querySelectorAll('path').forEach(path => {
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', 'currentColor');
      }),
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="iconoir" name="check-circle"></wa-icon>
  <wa-icon library="iconoir" name="drawer"></wa-icon>
  <wa-icon library="iconoir" name="keyframes"></wa-icon>
  <wa-icon library="iconoir" name="headset-help"></wa-icon>
  <wa-icon library="iconoir" name="color-picker"></wa-icon>
  <wa-icon library="iconoir" name="wifi"></wa-icon>
</div>
`);

/**
 * This will register the [Ionicons](https://ionicons.com/) library using the jsDelivr CDN. This library has three variations: outline (default), filled (`*-filled`), and sharp (`*-sharp`). A mutator function is required to polyfill a handful of styles we're not including.
 *
 * Icons in this library are licensed under the [MIT License](https://github.com/ionic-team/ionicons/blob/master/LICENSE).
 */
export const Ionicons = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('ionicons', {
    resolver: name =>
      \`https://cdn.jsdelivr.net/npm/ionicons@8.0.13/dist/ionicons/svg/\${name}.svg\`,
    mutator: svg => {
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('stroke', 'currentColor');
      [...svg.querySelectorAll('.ionicon-fill-none')].map(el =>
        el.setAttribute('fill', 'none'),
      );
      [...svg.querySelectorAll('.ionicon-stroke-width')].map(el =>
        el.setAttribute('stroke-width', '32px'),
      );
    },
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="ionicons" name="alarm"></wa-icon>
  <wa-icon library="ionicons" name="american-football"></wa-icon>
  <wa-icon library="ionicons" name="bug"></wa-icon>
  <wa-icon library="ionicons" name="chatbubble"></wa-icon>
  <wa-icon library="ionicons" name="settings"></wa-icon>
  <wa-icon library="ionicons" name="warning"></wa-icon>
  <br />
  <wa-icon library="ionicons" name="alarm-outline"></wa-icon>
  <wa-icon library="ionicons" name="american-football-outline"></wa-icon>
  <wa-icon library="ionicons" name="bug-outline"></wa-icon>
  <wa-icon library="ionicons" name="chatbubble-outline"></wa-icon>
  <wa-icon library="ionicons" name="settings-outline"></wa-icon>
  <wa-icon library="ionicons" name="warning-outline"></wa-icon>
  <br />
  <wa-icon library="ionicons" name="alarm-sharp"></wa-icon>
  <wa-icon library="ionicons" name="american-football-sharp"></wa-icon>
  <wa-icon library="ionicons" name="bug-sharp"></wa-icon>
  <wa-icon library="ionicons" name="chatbubble-sharp"></wa-icon>
  <wa-icon library="ionicons" name="settings-sharp"></wa-icon>
  <wa-icon library="ionicons" name="warning-sharp"></wa-icon>
</div>
`);

/**
 * This will register the [Jam Icons](https://jam-icons.com/) library using the jsDelivr CDN. This library has two variations: regular (default) and filled (`*-f`). A mutator function is required to set the SVG's `fill` to `currentColor`.
 *
 * Icons in this library are licensed under the [MIT License](https://github.com/michaelampr/jam/blob/master/LICENSE).
 */
export const JamIcons = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('jam', {
    resolver: name =>
      \`https://cdn.jsdelivr.net/npm/jam-icons@2.0.0/svg/\${name}.svg\`,
    mutator: svg => svg.setAttribute('fill', 'currentColor'),
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="jam" name="calendar"></wa-icon>
  <wa-icon library="jam" name="camera"></wa-icon>
  <wa-icon library="jam" name="filter"></wa-icon>
  <wa-icon library="jam" name="leaf"></wa-icon>
  <wa-icon library="jam" name="picture"></wa-icon>
  <wa-icon library="jam" name="set-square"></wa-icon>
  <br />
  <wa-icon library="jam" name="calendar-f"></wa-icon>
  <wa-icon library="jam" name="camera-f"></wa-icon>
  <wa-icon library="jam" name="filter-f"></wa-icon>
  <wa-icon library="jam" name="leaf-f"></wa-icon>
  <wa-icon library="jam" name="picture-f"></wa-icon>
  <wa-icon library="jam" name="set-square-f"></wa-icon>
</div>
`);

/**
 * This will register the [Material Icons](https://material.io/resources/icons/?style=baseline) library using the jsDelivr CDN. This library has three variations: outline (default), round (`*_round`), and sharp (`*_sharp`). A mutator function is required to set the SVG's `fill` to `currentColor`.
 *
 * Icons in this library are licensed under the [Apache 2.0 License](https://github.com/google/material-design-icons/blob/master/LICENSE).
 */
export const MaterialIcons = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('material', {
    resolver: name => {
      const match = name.match(/^(.*?)(_(round|sharp))?$/);
      return \`https://cdn.jsdelivr.net/npm/@material-icons/svg@1.0.33/svg/\${match[1]}/\${match[3] || 'outline'}.svg\`;
    },
    mutator: svg => svg.setAttribute('fill', 'currentColor'),
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="material" name="notifications"></wa-icon>
  <wa-icon library="material" name="email"></wa-icon>
  <wa-icon library="material" name="delete"></wa-icon>
  <wa-icon library="material" name="volume_up"></wa-icon>
  <wa-icon library="material" name="settings"></wa-icon>
  <wa-icon library="material" name="shopping_basket"></wa-icon>
  <br />
  <wa-icon library="material" name="notifications_round"></wa-icon>
  <wa-icon library="material" name="email_round"></wa-icon>
  <wa-icon library="material" name="delete_round"></wa-icon>
  <wa-icon library="material" name="volume_up_round"></wa-icon>
  <wa-icon library="material" name="settings_round"></wa-icon>
  <wa-icon library="material" name="shopping_basket_round"></wa-icon>
  <br />
  <wa-icon library="material" name="notifications_sharp"></wa-icon>
  <wa-icon library="material" name="email_sharp"></wa-icon>
  <wa-icon library="material" name="delete_sharp"></wa-icon>
  <wa-icon library="material" name="volume_up_sharp"></wa-icon>
  <wa-icon library="material" name="settings_sharp"></wa-icon>
  <wa-icon library="material" name="shopping_basket_sharp"></wa-icon>
</div>
`);

/**
 * This will register the [Remix Icon](https://remixicon.com/) library using the jsDelivr CDN. This library groups icons by categories, so the name must include the category and icon separated by a slash, as well as the `-line` or `-fill` suffix as needed. A mutator function is required to set the SVG's `fill` to `currentColor`.
 *
 * Icons in this library are licensed under the [Apache 2.0 License](https://github.com/Remix-Design/RemixIcon/blob/master/License).
 */
export const RemixIcon = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('remixicon', {
    resolver: name => {
      const match = name.match(/^(.*?)\\/(.*?)?$/);
      match[1] = match[1].charAt(0).toUpperCase() + match[1].slice(1);
      return \`https://cdn.jsdelivr.net/npm/remixicon@4.9.1/icons/\${match[1]}/\${match[2]}.svg\`;
    },
    mutator: svg => svg.setAttribute('fill', 'currentColor'),
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="remixicon" name="business/cloud-line"></wa-icon>
  <wa-icon library="remixicon" name="design/brush-line"></wa-icon>
  <wa-icon library="remixicon" name="business/pie-chart-line"></wa-icon>
  <wa-icon library="remixicon" name="development/bug-line"></wa-icon>
  <wa-icon library="remixicon" name="media/image-line"></wa-icon>
  <wa-icon library="remixicon" name="system/alert-line"></wa-icon>
  <br />
  <wa-icon library="remixicon" name="business/cloud-fill"></wa-icon>
  <wa-icon library="remixicon" name="design/brush-fill"></wa-icon>
  <wa-icon library="remixicon" name="business/pie-chart-fill"></wa-icon>
  <wa-icon library="remixicon" name="development/bug-fill"></wa-icon>
  <wa-icon library="remixicon" name="media/image-fill"></wa-icon>
  <wa-icon library="remixicon" name="system/alert-fill"></wa-icon>
</div>
`);

/**
 * This will register the [Tabler Icons](https://tabler-icons.io/) library using the jsDelivr CDN. This library features over 1,950 open source icons.
 *
 * Icons in this library are licensed under the [MIT License](https://github.com/tabler/tabler-icons/blob/master/LICENSE).
 */
export const TablerIcons = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('tabler', {
    resolver: name =>
      \`https://cdn.jsdelivr.net/npm/@tabler/icons@2.47.0/icons/\${name}.svg\`,
    mutator: svg => {
      svg.style.fill = 'none';
      svg.setAttribute('stroke', 'currentColor');
    },
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="tabler" name="alert-triangle"></wa-icon>
  <wa-icon library="tabler" name="arrow-back"></wa-icon>
  <wa-icon library="tabler" name="at"></wa-icon>
  <wa-icon library="tabler" name="ball-baseball"></wa-icon>
  <wa-icon library="tabler" name="cake"></wa-icon>
  <wa-icon library="tabler" name="files"></wa-icon>
  <br />
  <wa-icon library="tabler" name="keyboard"></wa-icon>
  <wa-icon library="tabler" name="moon"></wa-icon>
  <wa-icon library="tabler" name="pig"></wa-icon>
  <wa-icon library="tabler" name="printer"></wa-icon>
  <wa-icon library="tabler" name="ship"></wa-icon>
  <wa-icon library="tabler" name="toilet-paper"></wa-icon>
</div>
`);

/**
 * This will register the [Unicons](https://iconscout.com/unicons) library using the jsDelivr CDN. This library has two variations: line (default) and solid (`*-s`). A mutator function is required to set the SVG's `fill` to `currentColor`.
 *
 * Icons in this library are licensed under the [Apache 2.0 License](https://github.com/Iconscout/unicons/blob/master/LICENSE). Some of the icons that appear on the Unicons website, particularly many of the solid variations, require a license and are therefore not available in the CDN.
 */
export const Unicons = meta.story(() => `
<script type="module">
  import { registerIconLibrary } from '/dist/webawesome.js';

  registerIconLibrary('unicons', {
    resolver: name => {
      const match = name.match(/^(.*?)(-s)?$/);
      return \`https://cdn.jsdelivr.net/npm/@iconscout/unicons@4.2.0/svg/\${match[2] === '-s' ? 'solid' : 'line'}/\${
        match[1]
      }.svg\`;
    },
    mutator: svg => svg.setAttribute('fill', 'currentColor'),
  });
</script>

<div style="font-size: 24px">
  <wa-icon library="unicons" name="clock"></wa-icon>
  <wa-icon library="unicons" name="graph-bar"></wa-icon>
  <wa-icon library="unicons" name="padlock"></wa-icon>
  <wa-icon library="unicons" name="polygon"></wa-icon>
  <wa-icon library="unicons" name="rocket"></wa-icon>
  <wa-icon library="unicons" name="star"></wa-icon>
  <br />
  <wa-icon library="unicons" name="clock-s"></wa-icon>
  <wa-icon library="unicons" name="graph-bar-s"></wa-icon>
  <wa-icon library="unicons" name="padlock-s"></wa-icon>
  <wa-icon library="unicons" name="polygon-s"></wa-icon>
  <wa-icon library="unicons" name="rocket-s"></wa-icon>
  <wa-icon library="unicons" name="star-s"></wa-icon>
</div>
`);

/**
 * Give an icon a `label` when it carries meaning on its own — when it's the only content of a control, or conveys status. Omit it when nearby text already says the same; unlabeled icons are hidden from assistive devices.
 *
 * <table>
 *   <thead>
 *     <tr>
 *       <th>Scenario</th>
 *       <th>Label?</th>
 *       <th>In Context</th>
 *       <th>Why</th>
 *     </tr>
 *   </thead>
 *   <tbody>
 *     <tr>
 *       <td>Icon-only control</td>
 *       <td>Yes</td>
 *       <td style="white-space: nowrap;">
 *         <wa-button appearance="outlined" size="s"><wa-icon name="gear" label="Settings"></wa-icon></wa-button>
 *       </td>
 *       <td><small>The icon is the button's only content, so the <code>label</code> gives it an accessible name.</small></td>
 *     </tr>
 *     <tr>
 *       <td>Status icon</td>
 *       <td>Yes</td>
 *       <td style="white-space: nowrap;">
 *         <wa-badge variant="success"><wa-icon name="circle-check" label="Paid"></wa-icon> Invoice #1042</wa-badge>
 *       </td>
 *       <td><small>The icon conveys status the nearby text doesn't.</small></td>
 *     </tr>
 *     <tr>
 *       <td>Icon beside its own text</td>
 *       <td>No</td>
 *       <td style="white-space: nowrap;">
 *         <wa-button appearance="outlined" size="s">
 *           <wa-icon slot="start" name="arrow-up-from-bracket"></wa-icon> Share
 *         </wa-button>
 *       </td>
 *       <td><small>The visible “Share” text already names the action; a label would be announced twice.</small></td>
 *     </tr>
 *     <tr>
 *       <td>Decorative</td>
 *       <td>No</td>
 *       <td style="white-space: nowrap;">
 *         <wa-callout variant="brand" size="s" style="padding: 0.5em 0.75em;">
 *           <wa-icon slot="icon" name="circle-info"></wa-icon>
 *           Check your inbox
 *         </wa-callout>
 *       </td>
 *       <td><small>It only decorates text that already carries the meaning.</small></td>
 *     </tr>
 *   </tbody>
 * </table>
 *
 * Set the `label` attribute to the text a screen reader should announce:
 */
export const LabelingIcons = meta.story(() => `
<wa-icon
  name="circle-check"
  label="Task complete"
  style="font-size: 2em"
></wa-icon>
<wa-icon
  name="triangle-exclamation"
  label="Warning"
  style="font-size: 2em"
></wa-icon>
<wa-icon name="trash" label="Delete" style="font-size: 2em"></wa-icon>
<wa-icon name="bell" label="Notifications" style="font-size: 2em"></wa-icon>
`);
