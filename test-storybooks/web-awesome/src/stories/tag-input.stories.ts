import preview from '../../.storybook/preview';

/**
 * Tag inputs collect a list of short values, such as keywords, email addresses, or labels, as removable tags.
 * Users add a tag by typing and pressing Enter or a delimiter, and each tag is submitted as its own form value.
 *
 * > **Info:** This component works with standard `<form>` elements. See [form controls](https://webawesome.com/docs/form-controls) for form submission and client-side validation.
 */
const meta = preview.meta({
  title: 'Components/Tag Input',
  component: 'wa-tag-input',
});

export const Default = meta.story(() => `
<wa-tag-input
  label="Keywords"
  placeholder="Add a keyword"
  value="design, accessibility"
></wa-tag-input>
`);

/**
 * Use the `label` attribute to give the tag input an accessible label. For labels that contain HTML, use the `label` slot instead.
 */
export const Label = meta.story(() => `
<wa-tag-input label="Skills"></wa-tag-input>
`);

/**
 * Add a descriptive hint with the `hint` attribute. For hints that contain HTML, use the `hint` slot instead.
 */
export const Hint = meta.story(() => `
<wa-tag-input
  label="Ingredients"
  hint="Press Enter or type a comma after each ingredient."
></wa-tag-input>
`);

/**
 * Use the `placeholder` attribute to show prompt text in the text box. The placeholder is hidden once the maximum number of tags is reached.
 */
export const Placeholder = meta.story(() => `
<wa-tag-input label="Guest list" placeholder="Add a name"></wa-tag-input>
`);

/**
 * Use the `value` attribute to start with a list of tags. Separate each tag with the delimiter, a comma by default.
 *
 * > **Info:** Framework users can bind directly to the `value` property, an array of strings.
 */
export const InitialValue = meta.story(() => `
<wa-tag-input
  label="Toppings"
  value="Mushrooms, Olives, Peppers"
></wa-tag-input>
`);

/**
 * Use the `delimiter` attribute to change which characters turn typed text into a tag. Each character in the string is a separate delimiter, and pasted text is split on the same characters. Set it to an empty string so only `Enter` adds a tag.
 *
 * Text left in the text box becomes a tag when the tag input loses focus. Text that can't become a tag is discarded.
 */
export const Delimiter = meta.story(() => `
<div class="wa-stack">
  <wa-tag-input
    label="Space-separated"
    delimiter=" "
    placeholder="Type a word and a space"
  ></wa-tag-input>
  <wa-tag-input
    label="Commas or semicolons"
    delimiter=",;"
    placeholder="Type a value and , or ;"
  ></wa-tag-input>
  <wa-tag-input
    label="Enter only"
    delimiter=""
    placeholder="Type a value and press Enter"
  ></wa-tag-input>
</div>
`);

/**
 * Pasting delimiter-separated text adds a tag for each value in one step. The same rules apply as when typing, so values that can't become tags, such as duplicates and anything past `max-tags`, stay in the text box instead of being lost. Pasted text without a delimiter is inserted as ordinary text.
 */
export const Pasting = meta.story(() => `
<wa-copy-button value="Cumin, Paprika, Coriander, Turmeric">
  <wa-button appearance="filled">
    <wa-icon slot="start" name="clipboard"></wa-icon>
    Copy spices
  </wa-button>
</wa-copy-button>

<wa-divider></wa-divider>

<wa-tag-input
  label="Spices"
  placeholder="Paste the copied list here"
></wa-tag-input>
`);

/**
 * Add the `with-clear` attribute to show a button that removes every tag at once. The button only appears once there is at least one tag.
 */
export const Clearable = meta.story(() => `
<wa-tag-input
  label="Tickers"
  value="AAPL, MSFT, NVDA"
  with-clear
></wa-tag-input>
`);

/**
 * Use the `max-tags` attribute to cap the number of tags. Once the limit is reached, no more tags can be added until one is removed.
 */
export const MaxTags = meta.story(() => `
<wa-tag-input
  label="Desert island albums"
  hint="Choose up to three."
  value="Kind of Blue, Rumours"
  max-tags="3"
  placeholder="Add an album"
></wa-tag-input>
`);

/**
 * Duplicate tags are ignored by default. Add the `allow-duplicates` attribute to let the same value appear more than once.
 */
export const AllowingDuplicates = meta.story(() => `
<wa-tag-input
  label="Dice rolls"
  value="6, 6"
  allow-duplicates
  placeholder="Roll again"
></wa-tag-input>
`);

/** Use the `appearance` attribute to change the tag input's visual style. */
export const Appearance = meta.story(() => `
<div class="wa-stack">
  <wa-tag-input
    appearance="outlined"
    value="Outlined"
    label="Outlined"
  ></wa-tag-input>
  <wa-tag-input
    appearance="filled"
    value="Filled"
    label="Filled"
  ></wa-tag-input>
  <wa-tag-input
    appearance="filled-outlined"
    value="Filled outlined"
    label="Filled outlined"
  ></wa-tag-input>
</div>
`);

/** Use the `pill` attribute to give the tag input and its tags rounded edges. */
export const Pill = meta.story(() => `
<wa-tag-input label="Interests" value="Hiking, Chess" pill></wa-tag-input>
`);

/** Use the `size` attribute to change the tag input's size. The tags scale with it. */
export const Size = meta.story(() => `
<div class="wa-stack">
  <wa-tag-input
    size="xs"
    label="Extra small"
    value="Extra small"
  ></wa-tag-input>
  <wa-tag-input size="s" label="Small" value="Small"></wa-tag-input>
  <wa-tag-input size="m" label="Medium" value="Medium"></wa-tag-input>
  <wa-tag-input size="l" label="Large" value="Large"></wa-tag-input>
  <wa-tag-input
    size="xl"
    label="Extra large"
    value="Extra large"
  ></wa-tag-input>
</div>
`);

/** Use the `disabled` attribute to disable a tag input. */
export const Disabled = meta.story(() => `
<wa-tag-input label="Assignees" value="Ada, Grace" disabled></wa-tag-input>
`);

/**
 * Use the `readonly` attribute to show tags that can't be changed. Unlike `disabled`, a readonly tag input stays focusable and its value is still submitted with the form.
 */
export const Readonly = meta.story(() => `
<wa-tag-input label="Roles" value="Owner, Maintainer" readonly></wa-tag-input>
`);

/**
 * Use the `start` and `end` slots to add presentational elements such as `<wa-icon>` inside the tag input.
 */
export const StartEndDecorations = meta.story(() => `
<div class="wa-stack">
  <wa-tag-input label="Recipients" placeholder="Add an email">
    <wa-icon slot="start" name="envelope"></wa-icon>
  </wa-tag-input>
  <wa-tag-input label="Keywords" placeholder="Add a keyword">
    <wa-icon slot="start" name="tag"></wa-icon>
    <wa-icon slot="end" name="circle-info"></wa-icon>
  </wa-tag-input>
</div>
`);

/**
 * Add the `required` attribute to require at least one tag. Use the `min-tags` and `max-tags` attributes to validate the number of tags. `min-tags` only applies once there is at least one tag, so pair it with `required` to make tags mandatory. `max-tags` also prevents adding more.
 */
export const Validation = meta.story(() => `
<form class="tag-input-validation">
  <wa-tag-input
    name="tags"
    label="Tags"
    hint="Add between two and five tags."
    min-tags="2"
    max-tags="5"
    required
  ></wa-tag-input>
  <br />
  <wa-button appearance="filled" type="submit">Submit</wa-button>
  <wa-button type="reset">Reset</wa-button>
</form>

<script type="module">
  const form = document.querySelector('.tag-input-validation');

  form.addEventListener('submit', event => {
    event.preventDefault();
    alert(\`Submitted: \${new FormData(form).getAll('tags').join(', ')}\`);
  });
</script>
`);

/**
 * Use the `setCustomValidity()` method to set a custom validation message. This will prevent the form from submitting and make the browser display the error message you provide. To clear the error, call this function with an empty string.
 */
export const CustomValidity = meta.story(() => `
<form class="tag-input-custom-validity">
  <wa-tag-input
    name="emails"
    label="Invite"
    hint="Every tag must be an email address."
    placeholder="name@example.com"
  ></wa-tag-input>
  <br />
  <wa-button appearance="filled" type="submit">Send invites</wa-button>
</form>

<script type="module">
  const form = document.querySelector('.tag-input-custom-validity');
  const tagInput = form.querySelector('wa-tag-input');

  tagInput.addEventListener('change', () => {
    const invalid = tagInput.value.filter(tag => !tag.includes('@'));
    tagInput.setCustomValidity(
      invalid.length ? \`Not an email address: \${invalid.join(', ')}\` : '',
    );
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    alert('Invites sent');
  });
</script>
`);

/**
 * The `wa-create` event fires before typed text becomes a tag. Call `event.preventDefault()` to reject it, for example to enforce a format.
 *
 * > **Warning:** **Tell people why a tag was rejected.**
 * > Rejecting a tag produces no message of its own. Update the `hint` or call `setCustomValidity()` from your listener so the reason reaches screen readers too.
 */
export const RejectingTags = meta.story(() => `
<wa-tag-input
  class="tag-input-reject"
  label="Usernames"
  hint="Letters, numbers, and underscores only."
  placeholder="Add a username"
></wa-tag-input>

<script type="module">
  const tagInput = document.querySelector('.tag-input-reject');

  tagInput.addEventListener('wa-create', event => {
    if (!/^\\w+$/.test(event.detail.inputValue)) {
      event.preventDefault();
    }
  });
</script>
`);

/**
 * Listen for the `change` event to respond when a tag is added or removed. The `value` property holds the current list.
 */
export const ReactingToChanges = meta.story(() => `
<div class="tag-input-changes">
  <wa-tag-input label="Labels" value="bug, help wanted"></wa-tag-input>
  <p>Labels: <code class="output">bug, help wanted</code></p>
</div>

<script type="module">
  const container = document.querySelector('.tag-input-changes');
  const tagInput = container.querySelector('wa-tag-input');
  const output = container.querySelector('.output');

  tagInput.addEventListener('change', () => {
    output.textContent = tagInput.value.join(', ') || '(none)';
  });
</script>
`);

/**
 * Use [CSS parts](https://webawesome.com/docs/components/tag-input#css-parts) to style the tags and the text box.
 */
export const Customizing = meta.story(() => `
<wa-tag-input
  class="tag-input-styled"
  label="Genres"
  value="Jazz, Ambient, Techno"
></wa-tag-input>

<style>
  .tag-input-styled::part(tag) {
    background-color: var(--wa-color-brand-fill-quiet);
    border-color: var(--wa-color-brand-border-quiet);
    color: var(--wa-color-brand-on-quiet);
  }

  .tag-input-styled::part(tag__remove-button) {
    color: var(--wa-color-brand-on-quiet);
  }
</style>
`);
