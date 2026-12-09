import preview from '../../.storybook/preview';

/**
 * Dropdowns display a list of options triggered by a button or other element. They support keyboard
 * navigation, submenus, and checkable items for building menus and context actions.
 *
 * A dropdown pairs a trigger with a panel: activating the trigger opens the panel, and interacting outside it closes the panel. Most dropdowns hold [dropdown items](https://webawesome.com/docs/components/dropdown-item), but the API also gives you direct control over showing, hiding, and positioning the panel for lower-level uses.
 */
const meta = preview.meta({
  title: 'Components/Dropdown',
  component: 'wa-dropdown',
});

export const Default = meta.story(() => `
<wa-dropdown>
  <wa-button appearance="filled" slot="trigger" with-caret>Options</wa-button>

  <wa-dropdown-item value="edit">Edit</wa-dropdown-item>
  <wa-dropdown-item value="duplicate">Duplicate</wa-dropdown-item>
  <wa-dropdown-item value="delete">Delete</wa-dropdown-item>
</wa-dropdown>
`);

/**
 * Use the `icon` slot to add an icon before a [dropdown item's](https://webawesome.com/docs/components/dropdown-item) label. This works best with [icon](https://webawesome.com/docs/components/icon) elements.
 */
export const ShowingIcons = meta.story(() => `
<wa-dropdown>
  <wa-button appearance="filled" slot="trigger" with-caret>Edit</wa-button>

  <wa-dropdown-item value="cut">
    <wa-icon slot="icon" name="scissors"></wa-icon>
    Cut
  </wa-dropdown-item>

  <wa-dropdown-item value="copy">
    <wa-icon slot="icon" name="copy"></wa-icon>
    Copy
  </wa-dropdown-item>

  <wa-dropdown-item value="paste">
    <wa-icon slot="icon" name="paste"></wa-icon>
    Paste
  </wa-dropdown-item>

  <wa-dropdown-item value="delete" variant="danger">
    <wa-icon slot="icon" name="trash"></wa-icon>
    Delete
  </wa-dropdown-item>
</wa-dropdown>
`);

/**
 * Use any heading (`<h1>`–`<h6>`) to label a group of items, and the [`<wa-divider>`](https://webawesome.com/docs/components/divider) element to separate them.
 */
export const ShowingLabelsDividers = meta.story(() => `
<wa-dropdown>
  <wa-button appearance="filled" slot="trigger" with-caret>Device</wa-button>

  <h3>Type</h3>
  <wa-dropdown-item value="phone">Phone</wa-dropdown-item>
  <wa-dropdown-item value="tablet">Tablet</wa-dropdown-item>
  <wa-dropdown-item value="desktop">Desktop</wa-dropdown-item>

  <wa-divider></wa-divider>

  <wa-dropdown-item value="more">More options…</wa-dropdown-item>
</wa-dropdown>
`);

/**
 * Use the `details` slot to show secondary content after the label, such as a keyboard shortcut.
 */
export const ShowingDetails = meta.story(() => `
<wa-dropdown>
  <wa-button appearance="filled" slot="trigger" with-caret>Message</wa-button>

  <wa-dropdown-item value="reply">
    Reply
    <span slot="details">⌘R</span>
  </wa-dropdown-item>

  <wa-dropdown-item value="forward">
    Forward
    <span slot="details">⌘F</span>
  </wa-dropdown-item>

  <wa-dropdown-item value="move">
    Move
    <span slot="details">⌘M</span>
  </wa-dropdown-item>

  <wa-divider></wa-divider>

  <wa-dropdown-item value="archive">
    Archive
    <span slot="details">⌘A</span>
  </wa-dropdown-item>

  <wa-dropdown-item value="delete" variant="danger">
    Delete
    <span slot="details">Del</span>
  </wa-dropdown-item>
</wa-dropdown>
`);

/**
 * Set `type="checkbox"` to turn a [dropdown item](https://webawesome.com/docs/components/dropdown-item) into a toggle, and add `checked` to start it on. Selecting a checkable item flips its `checked` state and closes the dropdown; cancel the `wa-select` event to keep it open instead.
 *
 * > **Info:** When any item is checkable, every item in the dropdown gains matching padding so labels stay aligned.
 */
export const CheckableItems = meta.story(() => `
<div class="dropdown-checkboxes">
  <wa-dropdown>
    <wa-button appearance="filled" slot="trigger" with-caret>View</wa-button>

    <wa-dropdown-item type="checkbox" value="canvas" checked
      >Show canvas</wa-dropdown-item
    >
    <wa-dropdown-item type="checkbox" value="grid" checked
      >Show grid</wa-dropdown-item
    >
    <wa-dropdown-item type="checkbox" value="source"
      >Show source</wa-dropdown-item
    >

    <wa-divider></wa-divider>

    <wa-dropdown-item value="preferences">Preferences…</wa-dropdown-item>
  </wa-dropdown>
</div>

<script type="module">
  const container = document.querySelector('.dropdown-checkboxes');
  const dropdown = container.querySelector('wa-dropdown');

  dropdown.addEventListener('wa-select', event => {
    if (event.detail.item.type === 'checkbox') {
      console.log(
        event.detail.item.value,
        event.detail.item.checked ? 'checked' : 'unchecked',
      );
    } else {
      console.log(event.detail.item.value);
    }
  });
</script>
`);

/**
 * Set `href` on a [dropdown item](https://webawesome.com/docs/components/dropdown-item) to navigate when the item is selected. The `target`, `rel`, and `download` attributes work the same as they do on an `<a>` element.
 *
 * Link items still emit `wa-select`, so you can react to them like any other item. Calling `event.preventDefault()` cancels the navigation along with the close. Items that open a submenu ignore `href`, since selecting them opens the submenu instead of navigating.
 *
 * Modifier keys work as expected in most browsers, so [[Command]] + clicking a link item opens it in a new tab. Safari is the exception, as it ignores modifier keys on synthetic clicks.
 *
 * > **Warning:** **Link items aren't announced as links.**
 * > A dropdown item keeps its `menuitem` role, so write labels that make the destination clear from context, adding a [visually hidden](https://webawesome.com/docs/utilities/visually-hidden) label when it needs more detail.
 */
export const LinkItems = meta.story(() => `
<wa-dropdown>
  <wa-button appearance="filled" slot="trigger" with-caret>Resources</wa-button>

  <wa-dropdown-item href="/docs/">
    <wa-icon slot="icon" name="book"></wa-icon>
    Documentation
  </wa-dropdown-item>

  <wa-dropdown-item
    href="https://github.com/shoelace-style/webawesome"
    target="_blank"
    rel="noreferrer"
  >
    <wa-icon slot="icon" name="github" family="brands"></wa-icon>
    GitHub
    <wa-icon slot="details" name="arrow-up-right-from-square"></wa-icon>
  </wa-dropdown-item>

  <wa-divider></wa-divider>

  <wa-dropdown-item href="/assets/images/awesome.svg" download="awesome.svg">
    <wa-icon slot="icon" name="download"></wa-icon>
    Download logo
  </wa-dropdown-item>
</wa-dropdown>
`);

/**
 * Set `variant="danger"` on a [dropdown item](https://webawesome.com/docs/components/dropdown-item) to flag a destructive action like deleting.
 */
export const DestructiveItems = meta.story(() => `
<wa-dropdown>
  <wa-button appearance="filled" slot="trigger" with-caret>Project</wa-button>

  <wa-dropdown-item value="share">
    <wa-icon slot="icon" name="share"></wa-icon>
    Share
  </wa-dropdown-item>

  <wa-dropdown-item value="preferences">
    <wa-icon slot="icon" name="gear"></wa-icon>
    Preferences
  </wa-dropdown-item>

  <wa-divider></wa-divider>

  <h3>Danger zone</h3>

  <wa-dropdown-item value="archive">
    <wa-icon slot="icon" name="archive"></wa-icon>
    Archive
  </wa-dropdown-item>

  <wa-dropdown-item value="delete" variant="danger">
    <wa-icon slot="icon" name="trash"></wa-icon>
    Delete
  </wa-dropdown-item>
</wa-dropdown>
`);

/**
 * To nest a menu, place [dropdown items](https://webawesome.com/docs/components/dropdown-item) inside another item with `slot="submenu"`. Add [dividers](https://webawesome.com/docs/components/divider) between groups as needed.
 *
 * > **Info:** An item that opens a submenu won't emit `wa-select` itself. Items inside the submenu do, unless they open a submenu of their own.
 *
 * > **Warning:** **Avoid nesting more than one level of submenu.**
 * > Deeply nested menus are hard to navigate, especially with a pointer. Flatten the structure or move secondary choices into a separate view when you can.
 */
export const Submenus = meta.story(() => `
<div class="dropdown-submenus">
  <wa-dropdown>
    <wa-button appearance="filled" slot="trigger" with-caret>File</wa-button>

    <wa-dropdown-item value="new">New</wa-dropdown-item>
    <wa-dropdown-item value="open">Open</wa-dropdown-item>

    <wa-divider></wa-divider>

    <wa-dropdown-item>
      Export
      <wa-dropdown-item slot="submenu" value="pdf">PDF</wa-dropdown-item>
      <wa-dropdown-item slot="submenu" value="docx"
        >Word document</wa-dropdown-item
      >
      <wa-dropdown-item slot="submenu" value="xlsx"
        >Excel spreadsheet</wa-dropdown-item
      >
      <wa-dropdown-item slot="submenu" value="csv">CSV</wa-dropdown-item>
    </wa-dropdown-item>

    <wa-dropdown-item>
      Options
      <wa-dropdown-item slot="submenu" type="checkbox" value="compress"
        >Compress files</wa-dropdown-item
      >
      <wa-dropdown-item slot="submenu" type="checkbox" checked value="metadata"
        >Include metadata</wa-dropdown-item
      >
      <wa-dropdown-item slot="submenu" type="checkbox" value="password"
        >Password protect</wa-dropdown-item
      >
    </wa-dropdown-item>
  </wa-dropdown>
</div>

<script type="module">
  const container = document.querySelector('.dropdown-submenus');
  const dropdown = container.querySelector('wa-dropdown');

  dropdown.addEventListener('wa-select', event => {
    console.log(event.detail.item.value);
  });
</script>
`);

/**
 * Add `disabled` to any [dropdown item](https://webawesome.com/docs/components/dropdown-item) to make it unselectable.
 */
export const Disabled = meta.story(() => `
<wa-dropdown>
  <wa-button appearance="filled" slot="trigger" with-caret
    >Payment method</wa-button
  >

  <wa-dropdown-item value="cash">Cash</wa-dropdown-item>
  <wa-dropdown-item value="check" disabled>Personal check</wa-dropdown-item>
  <wa-dropdown-item value="credit">Credit card</wa-dropdown-item>
  <wa-dropdown-item value="gift-card">Gift card</wa-dropdown-item>
</wa-dropdown>
`);

/**
 * Set the `placement` attribute to control where the panel opens relative to the trigger. The panel shifts to a more optimal spot when the preferred placement doesn't have room.
 *
 * | Placement                                                                                | Opens                                                  |
 * | ---------------------------------------------------------------------------------------- | ------------------------------------------------------ |
 * | `bottom-start` default | Below the trigger, aligned to its start edge           |
 * | `bottom`, `bottom-end`                                                                   | Below the trigger, centered or aligned to the end edge |
 * | `top`, `top-start`, `top-end`                                                            | Above the trigger                                      |
 * | `right`, `right-start`, `right-end`                                                      | To the right of the trigger                            |
 * | `left`, `left-start`, `left-end`                                                         | To the left of the trigger                             |
 */
export const Placement = meta.story(() => `
<wa-dropdown placement="right-start">
  <wa-button appearance="filled" slot="trigger">
    File formats
    <wa-icon slot="end" name="chevron-right"></wa-icon>
  </wa-button>

  <wa-dropdown-item value="pdf">PDF document</wa-dropdown-item>
  <wa-dropdown-item value="docx">Word document</wa-dropdown-item>
  <wa-dropdown-item value="xlsx">Excel spreadsheet</wa-dropdown-item>
  <wa-dropdown-item value="pptx">PowerPoint presentation</wa-dropdown-item>
  <wa-dropdown-item value="txt">Plain text</wa-dropdown-item>
  <wa-dropdown-item value="json">JSON file</wa-dropdown-item>
</wa-dropdown>
`);

/**
 * Set the `distance` attribute to change the gap between the panel and the trigger, in pixels.
 */
export const Distance = meta.story(() => `
<wa-dropdown distance="30">
  <wa-button appearance="filled" slot="trigger" with-caret>Edit</wa-button>

  <wa-dropdown-item>Cut</wa-dropdown-item>
  <wa-dropdown-item>Copy</wa-dropdown-item>
  <wa-dropdown-item>Paste</wa-dropdown-item>

  <wa-divider></wa-divider>

  <wa-dropdown-item>Find</wa-dropdown-item>
  <wa-dropdown-item>Replace</wa-dropdown-item>
</wa-dropdown>
`);

/** Set the `skidding` attribute to slide the panel along the trigger, in pixels. */
export const Offset = meta.story(() => `
<wa-dropdown skidding="30">
  <wa-button appearance="filled" slot="trigger" with-caret>Edit</wa-button>

  <wa-dropdown-item>Cut</wa-dropdown-item>
  <wa-dropdown-item>Copy</wa-dropdown-item>
  <wa-dropdown-item>Paste</wa-dropdown-item>

  <wa-divider></wa-divider>

  <wa-dropdown-item>Find</wa-dropdown-item>
  <wa-dropdown-item>Replace</wa-dropdown-item>
</wa-dropdown>
`);

/**
 * Style the panel through the `menu` part. The `<wa-dropdown>` element doesn't render a box of its own, so styles set on it won't reach the panel.
 */
export const Customizing = meta.story(() => `
<wa-dropdown class="brand-dropdown">
  <wa-button appearance="filled" slot="trigger" with-caret>Edit</wa-button>

  <wa-dropdown-item>Cut</wa-dropdown-item>
  <wa-dropdown-item>Copy</wa-dropdown-item>
  <wa-dropdown-item>Paste</wa-dropdown-item>
</wa-dropdown>

<style>
  wa-dropdown.brand-dropdown::part(menu) {
    background-color: var(--wa-color-brand-fill-quiet);
    border-color: var(--wa-color-brand-border-quiet);
    border-radius: var(--wa-border-radius-l);
  }
</style>
`);

/**
 * When an item is selected, the dropdown emits the `wa-select` event. Inspect `event.detail.item` for the selected [dropdown item](https://webawesome.com/docs/components/dropdown-item); if you set a `value` on each item, read it from `event.detail.item.value`.
 *
 * > **Info:** To keep the dropdown open after a selection, call `event.preventDefault()` in the `wa-select` handler.
 */
export const ReactingToSelections = meta.story(() => `
<div class="dropdown-zoom-demo">
  <div class="dropdown-zoom-stage">
    <div class="dropdown-zoom-content">
      <wa-icon name="image"></wa-icon>
      <span class="dropdown-zoom-level">100%</span>
    </div>
  </div>

  <wa-dropdown>
    <wa-button appearance="filled" slot="trigger" with-caret>View</wa-button>
    <wa-dropdown-item value="zoom-in">Zoom in</wa-dropdown-item>
    <wa-dropdown-item value="zoom-out">Zoom out</wa-dropdown-item>
    <wa-divider></wa-divider>
    <wa-dropdown-item value="actual">Actual size</wa-dropdown-item>
  </wa-dropdown>
</div>

<script type="module">
  const demo = document.querySelector('.dropdown-zoom-demo');
  const content = demo.querySelector('.dropdown-zoom-content');
  const level = demo.querySelector('.dropdown-zoom-level');
  const dropdown = demo.querySelector('wa-dropdown');
  let zoom = 1;

  dropdown.addEventListener('wa-select', event => {
    const action = event.detail.item.value;

    if (action === 'zoom-in') zoom = Math.min(zoom + 0.25, 2);
    if (action === 'zoom-out') zoom = Math.max(zoom - 0.25, 0.5);
    if (action === 'actual') zoom = 1;

    content.style.transform = \`scale(\${zoom})\`;
    level.textContent = \`\${Math.round(zoom * 100)}%\`;
  });
</script>

<style>
  .dropdown-zoom-demo .dropdown-zoom-stage {
    display: grid;
    place-items: center;
    height: 12rem;
    margin-block-end: 1rem;
    overflow: hidden;
    border-radius: var(--wa-border-radius-l);
    background-color: color-mix(
      in srgb,
      var(--wa-color-brand-fill-loud) 8%,
      transparent
    );
  }

  .dropdown-zoom-demo .dropdown-zoom-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--wa-space-2xs);
    transition: transform 150ms ease;
  }

  .dropdown-zoom-demo .dropdown-zoom-content wa-icon {
    font-size: 3rem;
    color: var(--wa-color-brand-fill-loud);
  }

  .dropdown-zoom-demo .dropdown-zoom-level {
    font-size: var(--wa-font-size-s);
    font-variant-numeric: tabular-nums;
  }
</style>
`);
