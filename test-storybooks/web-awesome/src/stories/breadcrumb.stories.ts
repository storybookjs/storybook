import preview from '../../.storybook/preview';

/**
 * Breadcrumbs display a trail of links that show users where they are in a site's hierarchy. They help users
 * understand the current location and navigate back to parent pages.
 *
 * Breadcrumbs are usually placed before a page's main content with the current page shown last to indicate the user's position in the navigation.
 */
const meta = preview.meta({
  title: 'Components/Breadcrumb',
  component: 'wa-breadcrumb',
});

export const Default = meta.story(() => `
<wa-breadcrumb>
  <wa-breadcrumb-item>Catalog</wa-breadcrumb-item>
  <wa-breadcrumb-item>Clothing</wa-breadcrumb-item>
  <wa-breadcrumb-item>Women's</wa-breadcrumb-item>
  <wa-breadcrumb-item>Shirts &amp; Tops</wa-breadcrumb-item>
</wa-breadcrumb>
`);

/**
 * By default, breadcrumb items are rendered as buttons so you can use them to navigate single-page applications. In this case, you'll need to add event listeners to handle clicks.
 *
 * For websites, you'll probably want to use links instead. You can make any breadcrumb item a link by applying an `href` attribute to it. Now, when the user activates it, they'll be taken to the corresponding page — no event listeners required.
 *
 * The last item represents the current page. Use `href=""` so it points at itself — `<wa-breadcrumb>` will mark it with `aria-current="page"` and style it as non-interactive for you.
 */
export const Links = meta.story(() => `
<wa-breadcrumb>
  <wa-breadcrumb-item href="https://example.com/home"
    >Homepage</wa-breadcrumb-item
  >

  <wa-breadcrumb-item href="https://example.com/home/services"
    >Our Services</wa-breadcrumb-item
  >

  <wa-breadcrumb-item href="https://example.com/home/services/digital"
    >Digital Media</wa-breadcrumb-item
  >

  <wa-breadcrumb-item href="">Web Design</wa-breadcrumb-item>
</wa-breadcrumb>
`);

/**
 * Use the `start` and `end` slots to add presentational elements like `<wa-icon>` next to any breadcrumb item.
 */
export const StartEndDecorations = meta.story(() => `
<wa-breadcrumb>
  <wa-breadcrumb-item>
    <wa-icon slot="start" name="house"></wa-icon>
    Home
  </wa-breadcrumb-item>
  <wa-breadcrumb-item>Articles</wa-breadcrumb-item>
  <wa-breadcrumb-item>
    <wa-icon slot="end" name="umbrella-beach"></wa-icon>
    Traveling
  </wa-breadcrumb-item>
</wa-breadcrumb>
`);

/**
 * Use the `separator` slot to change the separator that goes between breadcrumb items. Icons work well, but you can also use text or an image.
 */
export const Separator = meta.story(() => `
<wa-breadcrumb>
  <wa-icon slot="separator" name="angles-right" variant="solid"></wa-icon>
  <wa-breadcrumb-item>First</wa-breadcrumb-item>
  <wa-breadcrumb-item>Second</wa-breadcrumb-item>
  <wa-breadcrumb-item>Third</wa-breadcrumb-item>
</wa-breadcrumb>

<br />

<wa-breadcrumb>
  <wa-icon slot="separator" name="arrow-right" variant="solid"></wa-icon>
  <wa-breadcrumb-item>First</wa-breadcrumb-item>
  <wa-breadcrumb-item>Second</wa-breadcrumb-item>
  <wa-breadcrumb-item>Third</wa-breadcrumb-item>
</wa-breadcrumb>

<br />

<wa-breadcrumb>
  <span slot="separator">/</span>
  <wa-breadcrumb-item>First</wa-breadcrumb-item>
  <wa-breadcrumb-item>Second</wa-breadcrumb-item>
  <wa-breadcrumb-item>Third</wa-breadcrumb-item>
</wa-breadcrumb>
`);

/**
 * Breadcrumb labels match the color set on `<wa-breadcrumb-item>`. Content in the `start`, `end`, and `separator` slots can be styled using CSS parts.
 */
export const Colors = meta.story(() => `
<style>
  .redcrumbs wa-breadcrumb-item {
    color: var(--wa-color-red-40);
  }
  .redcrumbs wa-breadcrumb-item:last-of-type {
    color: var(--wa-color-red-60);
  }
  .redcrumbs wa-breadcrumb-item::part(separator) {
    color: var(--wa-color-red-80);
  }
  .redcrumbs wa-breadcrumb-item::part(start),
  .redcrumbs wa-breadcrumb-item::part(end) {
    color: currentColor;
  }
</style>
<wa-breadcrumb class="redcrumbs">
  <wa-breadcrumb-item>
    <wa-icon slot="start" name="house" variant="solid"></wa-icon>
    Home
  </wa-breadcrumb-item>
  <wa-breadcrumb-item>Articles</wa-breadcrumb-item>
  <wa-breadcrumb-item>Traveling</wa-breadcrumb-item>
</wa-breadcrumb>
`);

/** Dropdown menus can be placed in the default slot to provide additional options. */
export const Dropdowns = meta.story(() => `
<wa-breadcrumb>
  <wa-breadcrumb-item>Homepage</wa-breadcrumb-item>
  <wa-breadcrumb-item>
    <wa-dropdown>
      <wa-button slot="trigger" size="s" appearance="filled" pill>
        <wa-icon label="More options" name="ellipsis" variant="solid"></wa-icon>
      </wa-button>
      <wa-dropdown-item type="checkbox" checked>Web Design</wa-dropdown-item>
      <wa-dropdown-item type="checkbox">Web Development</wa-dropdown-item>
      <wa-dropdown-item type="checkbox">Marketing</wa-dropdown-item>
    </wa-dropdown>
  </wa-breadcrumb-item>
  <wa-breadcrumb-item>Our Services</wa-breadcrumb-item>
  <wa-breadcrumb-item>Digital Media</wa-breadcrumb-item>
</wa-breadcrumb>
`);
