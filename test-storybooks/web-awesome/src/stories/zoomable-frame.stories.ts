import preview from '../../.storybook/preview';

/**
 * Zoomable frames embed iframe content with built-in controls for zooming, panning, and managing interaction.
 */
const meta = preview.meta({
  title: 'Components/Zoomable Frame',
  component: 'wa-zoomable-frame',
});

export const Default = meta.story(() => `
<wa-zoomable-frame src="examples/themes/showcase.html" zoom="0.5">
</wa-zoomable-frame>
`);

/**
 * Set the `zoom` attribute to control the frame's zoom level. Use `1` for 100%, `2` for 200%, `0.5` for 50%, and so on.
 *
 * Define specific zoom increments with the `zoom-levels` attribute using space-separated percentages and decimal values like `zoom-levels="0.25 0.5 75% 100%"`.
 */
export const Zoom = meta.story(() => `
<wa-zoomable-frame
  src="examples/themes/showcase.html"
  zoom="0.5"
  zoom-levels="50% 0.75 100%"
>
</wa-zoomable-frame>
`);

/** Add the `without-controls` attribute to hide the zoom control interface from the frame. */
export const ZoomControls = meta.story(() => `
<wa-zoomable-frame
  src="examples/themes/showcase.html"
  without-controls
  zoom="0.5"
>
</wa-zoomable-frame>
`);

/**
 * Apply the `without-interaction` attribute to make the frame non-interactive. This also prevents keyboard navigation into the frame, which may impact accessibility for some users.
 */
export const UserInteraction = meta.story(() => `
<wa-zoomable-frame
  src="examples/themes/showcase.html"
  zoom="0.5"
  without-interaction
>
</wa-zoomable-frame>
`);

/**
 * Use the `sandbox` attribute to restrict what the embedded content can do. An empty `sandbox` applies every restriction; add space-separated tokens such as `allow-scripts` or `allow-same-origin` to lift specific ones. Both frames below load the same `srcdoc`, but only the second one is allowed to run its script.
 *
 * Use the `allow` attribute to set a [Permissions Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Permissions_Policy) that controls which browser features the embedded content can use. `allow="fullscreen"` is the modern equivalent of the older `allowfullscreen` attribute.
 *
 * ```html
 * <wa-zoomable-frame src="https://example.com/" allow="clipboard-write; fullscreen"> </wa-zoomable-frame>
 * ```
 *
 * > **Info:** **Set `allow` and `sandbox` before the frame loads.**
 * > The browser applies them when the frame navigates, so changing either one afterwards has no effect until `src` points at a new URL.
 */
export const PermissionsSandboxing = meta.story(() => `
<div class="wa-stack">
  <wa-zoomable-frame
    sandbox
    without-controls
    style="height: 4rem; background: var(--wa-color-danger-fill-quiet)"
    srcdoc="<body style='margin: 0; display: grid; place-items: center; height: 100vh; font-family: system-ui'><p><span id='icon' aria-hidden='true'>🧙</span> <span id='msg'>You shall not pass.</span></p><script>icon.textContent = '🐇'; msg.textContent = 'The script ran.'</script></body>"
  ></wa-zoomable-frame>

  <wa-zoomable-frame
    sandbox="allow-scripts"
    without-controls
    style="height: 4rem; background: var(--wa-color-success-fill-quiet)"
    srcdoc="<body style='margin: 0; display: grid; place-items: center; height: 100vh; font-family: system-ui'><p><span id='icon' aria-hidden='true'>🧙</span> <span id='msg'>You shall not pass.</span></p><script>icon.textContent = '🐇'; msg.textContent = 'The script ran.'</script></body>"
  ></wa-zoomable-frame>
</div>
`);

/**
 * By default, the frame does not sync theme classes into the iframe. Add the `with-theme-sync` attribute to mirror the host page's light/dark mode and [theme selector classes](https://webawesome.com/docs/theming-overview) (such as `wa-theme-*`, `wa-brand-*`, and `wa-palette-*`) into the iframe document. This is useful when the iframe renders Web Awesome styles that should match the host page's theme.
 */
export const ThemeSync = meta.story(() => `
<wa-zoomable-frame
  src="examples/themes/showcase.html"
  zoom="0.5"
  with-theme-sync
>
</wa-zoomable-frame>
`);
