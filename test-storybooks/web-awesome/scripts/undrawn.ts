// The Web Awesome elements of a story that are not drawn as a component: their tag is not defined,
// or they have no shadow root. A story counts as rendered only where this is empty, so a story whose
// Web Awesome did not load, which then shows its elements' text unstyled, does not pass as drawn.
// It runs in the page, so it uses nothing from outside itself.
export const undrawn = () =>
  [...document.querySelectorAll('#storybook-root *')]
    .filter(element => element.localName.startsWith('wa-'))
    .filter(element => !customElements.get(element.localName) || !element.shadowRoot)
    .map(element => element.localName)
    .filter((name, at, names) => names.indexOf(name) === at);
