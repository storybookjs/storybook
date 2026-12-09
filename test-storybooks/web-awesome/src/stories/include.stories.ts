import preview from '../../.storybook/preview';

/**
 * Fetches an external HTML file and embeds its contents inline on the page. Useful for reusing shared markup
 * like headers, footers, and partials across multiple pages.
 *
 * Included files are asynchronously requested using `window.fetch()`. Requests are cached, so the same file can be included multiple times, but only one request will be made.
 *
 * The included content will be inserted into the `<wa-include>` element's default slot so it can be easily accessed and styled through the light DOM.
 *
 * > **Warning:** Included markup is inserted into the page as-is, and scripts run when `allow-scripts` is set. Including untrusted content can lead to XSS attacks.
 */
const meta = preview.meta({
  title: 'Components/Include',
  component: 'wa-include',
});

export const Default = meta.story(() => `
<wa-include src="/assets/examples/include.html"></wa-include>
`);

/**
 * To include just one section of a file instead of the whole thing, add the target element's `id` as a hash to the `src`. Only the matching element's content is included, the rest of the file is ignored.
 *
 * If the file loads but the `id` isn't found, the `wa-include-error` event is emitted.
 */
export const IncludingPartOfAFile = meta.story(() => `
<wa-include src="/assets/examples/include.html#callout-fragment"></wa-include>
`);

/**
 * The same `#id` syntax also works against the current page, which is handy for reusing markup you've defined once. It pairs especially well with a `<template>`, whose content stays hidden until it's included.
 *
 * You get what's _inside_ the target, not the target element itself, either the children of a regular element, or the contents of a `<template>`. The original stays in place, so you can include it any number of times.
 */
export const IncludingATemplate = meta.story(() => `
<template id="greeting">
  <wa-callout variant="brand">
    <wa-icon slot="icon" name="hand-wave"></wa-icon>
    Hello from a template!
  </wa-callout>
</template>

<wa-include src="#greeting"></wa-include>
`);
