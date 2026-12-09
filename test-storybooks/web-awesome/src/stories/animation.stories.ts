import preview from '../../.storybook/preview';

/**
 * Animate elements declaratively with nearly 100 baked-in presets, or roll your own with custom keyframes.
 * Powered by the Web Animations API.
 *
 * To animate an element, wrap it in `<wa-animation>` and set the `name` attribute. The animation will not start until you add the `play` attribute. Refer to the [properties table](https://webawesome.com/docs/components/animation#attributes-and-properties) for a list of all animation options.
 *
 * > **Info:** The animation will only be applied to the first child element found in `<wa-animation>`.
 *
 * > **Warning:** **Respect users who prefer reduced motion.**
 * > `<wa-animation>` plays regardless of the user's motion preferences. Gate decorative animations behind a [`prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion) media query so they don't play for people who've asked to minimize motion.
 */
const meta = preview.meta({
  title: 'Components/Animation',
  component: 'wa-animation',
});

export const Default = meta.story(() => `
<div class="animation-overview">
  <wa-animation name="bounce" duration="2000" play
    ><div class="box"></div
  ></wa-animation>
  <wa-animation name="jello" duration="2000" play
    ><div class="box"></div
  ></wa-animation>
  <wa-animation name="heartBeat" duration="2000" play
    ><div class="box"></div
  ></wa-animation>
  <wa-animation name="flip" duration="2000" play
    ><div class="box"></div
  ></wa-animation>
</div>

<style>
  .animation-overview .box {
    display: inline-block;
    width: 100px;
    height: 100px;
    background-color: var(--wa-color-brand-fill-loud);
    margin: 1.5rem;
  }
</style>
`);

/**
 * This example demonstrates all of the baked-in animations and easings. Animations are based on those found in the popular [Animate.css](https://animate.style/) library.
 */
export const AnimationsEasings = meta.story(() => `
<div class="animation-sandbox">
  <wa-animation name="bounce" easing="ease-in-out" duration="2000" play>
    <div class="box"></div>
  </wa-animation>

  <wa-divider></wa-divider>

  <div class="controls">
    <wa-select label="Animation" value="bounce"></wa-select>
    <wa-select label="Easing" value="linear"></wa-select>
    <wa-input
      label="Playback Rate"
      type="number"
      min="0"
      max="2"
      step=".25"
      value="1"
    ></wa-input>
  </div>
</div>

<script type="module">
  import { getAnimationNames, getEasingNames } from './dist/webawesome.js';

  const container = document.querySelector('.animation-sandbox');
  const animation = container.querySelector('wa-animation');
  const animationName = container.querySelector(
    '.controls wa-select:nth-child(1)',
  );
  const easingName = container.querySelector(
    '.controls wa-select:nth-child(2)',
  );
  const playbackRate = container.querySelector('wa-input[type="number"]');
  const animations = getAnimationNames();
  const easings = getEasingNames();

  animations.map(name => {
    const option = Object.assign(document.createElement('wa-option'), {
      textContent: name,
      value: name,
    });
    animationName.appendChild(option);
  });

  easings.map(name => {
    const option = Object.assign(document.createElement('wa-option'), {
      textContent: name,
      value: name,
    });
    easingName.appendChild(option);
  });

  animationName.addEventListener(
    'change',
    () => (animation.name = animationName.value),
  );
  easingName.addEventListener(
    'change',
    () => (animation.easing = easingName.value),
  );
  playbackRate.addEventListener(
    'input',
    () => (animation.playbackRate = playbackRate.value),
  );
</script>

<style>
  .animation-sandbox .box {
    width: 100px;
    height: 100px;
    background-color: var(--wa-color-brand-fill-loud);
  }

  .animation-sandbox .controls {
    max-width: 300px;
    margin-top: 2rem;
  }

  .animation-sandbox .controls wa-select {
    margin-bottom: 1rem;
  }
</style>
`);

/**
 * Use an [Intersection Observer](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API) to control the animation when an element enters or exits the viewport. For example, scroll the box below in and out of your screen. The animation stops when the box exits the viewport and restarts each time it enters the viewport.
 */
export const UsingIntersectionObserver = meta.story(() => `
<div class="animation-scroll">
  <wa-animation name="jackInTheBox" duration="2000" iterations="1"
    ><div class="box"></div
  ></wa-animation>
</div>

<script type="module">
  const container = document.querySelector('.animation-scroll');
  const animation = container.querySelector('wa-animation');
  const box = animation.querySelector('.box');

  // Watch for the box to enter and exit the viewport. Note that we're observing the box, not the animation element!
  const observer = new IntersectionObserver(entries => {
    if (entries[0].isIntersecting) {
      // Start the animation when the box enters the viewport
      animation.play = true;
    } else {
      animation.play = false;
      animation.currentTime = 0;
    }
  });
  observer.observe(box);
</script>

<style>
  .animation-scroll .box {
    display: inline-block;
    width: 100px;
    height: 100px;
    background-color: var(--wa-color-brand-fill-loud);
  }
</style>
`);

/**
 * Supply your own [keyframe formats](https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API/Keyframe_Formats) to build custom animations.
 */
export const CustomKeyframeFormats = meta.story(() => `
<div class="animation-keyframes">
  <wa-animation easing="ease-in-out" duration="2000" play>
    <div class="box"></div>
  </wa-animation>
</div>

<script type="module">
  const animation = document.querySelector('.animation-keyframes wa-animation');
  animation.keyframes = [
    {
      offset: 0,
      easing: 'cubic-bezier(0.250, 0.460, 0.450, 0.940)',
      fillMode: 'both',
      transformOrigin: 'center center',
      transform: 'rotate(0)',
    },
    {
      offset: 1,
      easing: 'cubic-bezier(0.250, 0.460, 0.450, 0.940)',
      fillMode: 'both',
      transformOrigin: 'center center',
      transform: 'rotate(90deg)',
    },
  ];
</script>

<style>
  .animation-keyframes .box {
    width: 100px;
    height: 100px;
    background-color: var(--wa-color-brand-fill-loud);
  }
</style>
`);

/**
 * Animations won't play until you apply the `play` attribute. You can omit it initially, then apply it on demand such as after a user interaction. In this example, the button will animate once every time the button is clicked.
 */
export const PlayingAnimationsOnDemand = meta.story(() => `
<div class="animation-form">
  <wa-animation name="rubberBand" duration="1000" iterations="1">
    <wa-button appearance="filled" variant="brand">Click me</wa-button>
  </wa-animation>
</div>

<script type="module">
  const container = document.querySelector('.animation-form');
  const animation = container.querySelector('wa-animation');
  const button = container.querySelector('wa-button');

  button.addEventListener('click', () => {
    animation.play = true;
  });
</script>
`);
