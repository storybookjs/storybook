import preview from '../../.storybook/preview';

/**
 * Markdown elements render markdown content as HTML directly in the browser, with no server-side build step.
 *
 * The markdown component turns raw markdown into rendered HTML using the [Marked](https://marked.js.org/) library. Indentation is handled automatically. You can nest your markdown at any depth to match the surrounding HTML structure and the common leading whitespace will be stripped before parsing.
 *
 * > **Info:** **This component isn't suited for SEO-critical content.** Content renders client-side, so crawlers won't see it and it won't appear before JavaScript loads. It's best for prototypes, dashboards, and admin panels — not landing pages or blog posts.
 *
 * > **Warning:** **Do not use this component with unsanitized user input.** Markdown is parsed as-is without sanitization, so rendering untrusted content can lead to XSS vulnerabilities.
 */
const meta = preview.meta({
  title: 'Components/Markdown',
  component: 'wa-markdown',
});

export const Default = meta.story(() => `
<wa-markdown>
  <script type="text/markdown">
    ## Getting Started

    Here's a quick overview with **bold**, _italic_, and \`inline code\`.

    - Install the package
    - Import the component
    - Start writing markdown
  </script>
</wa-markdown>
`);

/**
 * Indentation inside the script is automatically normalized before the markdown parser sees it. This lets you indent your content to match the surrounding HTML without it being treated as a code block. The normalization process:
 *
 * 1. Converts leading tabs to spaces based on the configured tab stop width (default: 4)
 * 2. Trims blank lines from the start and end
 * 3. Determines the smallest indentation shared by all non-empty lines
 * 4. Removes that common prefix from every line
 *
 * This means you can write markdown at any indentation level and it will render correctly. Even if the content is indented by 8 spaces to match the HTML structure, the output renders as though it had no extra indentation at all.
 *
 * For tab-indented source files, adjust the tab stop width with the `tab-size` attribute.
 *
 * ```html
 * <wa-markdown tab-size="2">
 *   <script type="text/markdown">
 *     ...
 *   </script>
 * </wa-markdown>
 * ```
 */
export const WhitespaceNormalization = meta.story(() => `
<wa-markdown>
  <script type="text/markdown">
    ## Deeply Indented

    Even though this content is heavily indented in the source,
    the shared whitespace is stripped before parsing.

        Lines with extra indentation beyond the common
        prefix are preserved, like this code block.
  </script>
</wa-markdown>
`);

/**
 * All standard markdown formatting supported by Marked is available, including headings, lists, blockquotes, code blocks, links, and images.
 */
export const FormattingFeatures = meta.story(() => `
<wa-markdown>
  <script type="text/markdown">
    ## Feature Overview

    Steps to set up your project:

    1. Clone the repository
    2. Install dependencies
    3. Run the dev server

    A relevant quote:

    > "Simplicity is the ultimate sophistication." — Leonardo da Vinci

    And an autolink: <https://developer.mozilla.org>
  </script>
</wa-markdown>
`);

/**
 * All `<wa-markdown>` instances share a single [Marked](https://marked.js.org/using_advanced) instance. You can access it through any `<wa-markdown>` element's `marked` property. After making changes, call `WaMarkdown.updateAll()` to re-render every connected instance.
 *
 * > **Info:** **The Marked configuration is shared across every instance.** To make all `<wa-markdown>` elements pick up a change, call `WaMarkdown.updateAll()` instead of `renderMarkdown()` on a single element.
 */
export const ConfiguringMarked = meta.story(() => `
<wa-markdown id="markdown__config">
  <script type="text/markdown">
    Visit https://developer.mozilla.org for documentation.
  </script>
</wa-markdown>

<script type="module">
  await customElements.whenDefined('wa-markdown');
  const md = document.getElementById('markdown__config');

  await new Promise(requestAnimationFrame);

  // Customize the link renderer to open links in a new tab
  const renderer = {
    link(href, title, text) {
      const titleAttr = title ? \` title="\${title}"\` : '';
      return \`<a href="\${href}"\${titleAttr} target="_blank" rel="noopener">\${text}</a>\`;
    },
  };

  md.marked.use({ renderer });
  md.renderMarkdown();
</script>
`);

/**
 * Custom [Marked extensions](https://marked.js.org/using_advanced#extensions) can be applied through any element's `marked` property. The example below adds support for `==highlight==` syntax, wrapping matched text in `<mark>` tags.
 */
export const WritingACustomMarkedPlugin = meta.story(() => `
<wa-markdown id="markdown__plugin">
  <script type="text/markdown">
    This text has a ==highlighted phrase== in the middle.
  </script>
</wa-markdown>

<script type="module">
  await customElements.whenDefined('wa-markdown');
  const md = document.getElementById('markdown__plugin');

  const highlight = {
    extensions: [
      {
        name: 'highlight',
        level: 'inline',
        start(src) {
          return src.indexOf('==');
        },
        tokenizer(src) {
          const match = src.match(/^==([^=]+)==/);
          if (match) {
            return {
              type: 'highlight',
              raw: match[0],
              text: match[1],
            };
          }
        },
        renderer(token) {
          return \`<mark>\${token.text}</mark>\`;
        },
      },
    ],
  };

  md.marked.use(highlight);
  md.renderMarkdown();
</script>
`);

/**
 * The component parses and renders automatically when the script element is first slotted in. It does not watch for subsequent changes to the script's content. To re-render after modifying the source, update the script's `textContent` and call `renderMarkdown()`.
 *
 * <!-- Demo styles -->
 * <style>
 *   wa-markdown {
 *     h1,
 *     h2 {
 *       margin-block-start: 0;
 *     }
 *   }
 * </style>
 */
export const UpdatingContentDynamically = meta.story(() => `
<div id="markdown__dynamic">
  <wa-markdown id="markdown__dynamic-md">
    <script type="text/markdown">
      Click the button to swap this content out.
    </script>
  </wa-markdown>
  <br />
  <wa-button>Update content</wa-button>
</div>

<script type="module">
  await customElements.whenDefined('wa-markdown');
  const md = document.getElementById('markdown__dynamic-md');
  const button = document.querySelector('#markdown__dynamic wa-button');
  const script = md.querySelector('script[type="text/markdown"]');

  button.addEventListener('click', () => {
    script.textContent =
      '## Fresh Content\\n\\nThis was **swapped in** by calling \`renderMarkdown()\`.';
    md.renderMarkdown();
  });
</script>
`);
