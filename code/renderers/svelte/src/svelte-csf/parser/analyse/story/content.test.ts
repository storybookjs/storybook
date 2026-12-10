import { describe, expect, it } from 'vitest';

import { getStoryContentRawCode } from './content.ts';

import { getSvelteAST } from '../../ast.ts';
import { extractSvelteASTNodes } from '../../extract/svelte/nodes.ts';
import { dedent } from 'ts-dedent';

describe(getStoryContentRawCode.name, () => {
  describe('When a `<Story />` is a self-closing tag...', () => {
    it('prints the snippet that the `template` attribute references', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import SampleComponent from "./SampleComponent.svelte";

          const { Story } = defineMeta({
            component: SampleComponent,
          });
        </script>

        {#snippet template(args)}
          <SomeComponent {...args} />
        {/snippet}

        <Story name="Default" {template} />
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe('<SomeComponent {...args} />');
    });

    it('prints the `render` snippet of `defineMeta`', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import SampleComponent from "./SampleComponent.svelte";

          const { Story } = defineMeta({
            component: SampleComponent,
            render: template,
          });
        </script>

        {#snippet template(args)}
          <SomeComponent {...args} />
        {/snippet}

        <Story name="Default" />
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe('<SomeComponent {...args} />');
    });

    it('prints the `template` attribute snippet over the `render` snippet of `defineMeta`', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import SampleComponent from "./SampleComponent.svelte";

          const { Story } = defineMeta({
            component: SampleComponent,
            render: templateForRender,
          });
        </script>

        {#snippet templateForRender(args)}
          <SomeComponent wins="render" {...args} />
        {/snippet}

        {#snippet templateForTemplateAttribute(args)}
          <SomeComponent wins="templateAttribute" {...args} />
        {/snippet}

        <Story name="Default" template={templateForTemplateAttribute} />
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(`<SomeComponent wins="templateAttribute" {...args} />`);
    });

    it('prints the meta component with the args without `render` or `template`', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import SampleComponent from "./SampleComponent.svelte";

          const { Story } = defineMeta({
            component: SampleComponent,
          });
        </script>

        <Story name="Default" />
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(`<SampleComponent {...args} />`);
    });

    it('prints a member-expression component of a named import of an object', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import { Input } from "./input.ts";

          const { Story } = defineMeta({
            component: Input.Select,
          });
        </script>

        <Story name="Default" />
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(`<Input.Select {...args} />`);
    });

    it('prints a member-expression component of a namespace import', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import * as ns from "./components.ts";

          const { Story } = defineMeta({
            component: ns.Button,
          });
        </script>

        <Story name="Default" />
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(`<ns.Button {...args} />`);
    });
  });

  describe('When a `<Story />` is NOT a self-closing tag...', () => {
    it('prints the static children of an `asChild` story', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import SampleComponent from "./SampleComponent.svelte";

          const { Story } = defineMeta({
            component: SampleComponent,
          });
        </script>

        <Story name="Default" asChild>
          <h1>Static content</h1>
        </Story>
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(`<h1>Static content</h1>`);
    });

    it('keeps the indentation of the lines of a string or an attribute that spans lines', async () => {
      const code = [
        '<script module>',
        '\timport { defineMeta } from "@storybook/svelte";',
        '\tconst { Story } = defineMeta({});',
        '</script>',
        '',
        '<Story name="Default" asChild>',
        '\t<div>',
        '\t\t<Code value={`Error',
        '    at one',
        '    at two`} title="A',
        '  title" label={"x"} />',
        '\t</div>',
        '</Story>',
      ].join('\n');
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const component = svelteASTNodes.storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: { component, svelte: svelteASTNodes },
        originalCode: code,
      });

      expect(rawSource).toBe(
        [
          '<div>',
          '\t<Code value={`Error',
          '    at one',
          '    at two`} title="A',
          '  title" label={"x"} />',
          '</div>',
        ].join('\n')
      );
    });

    it('drops the indentation of markup that starts on the line of its `<Story>`', async () => {
      const code = [
        '<script module>',
        '\timport { defineMeta } from "@storybook/svelte";',
        '\tconst { Story } = defineMeta({});',
        '</script>',
        '',
        '<Story name="Default" asChild',
        '\t><div>',
        '\t\t<span>hi</span>',
        '\t</div></Story',
        '>',
      ].join('\n');
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const component = svelteASTNodes.storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: { component, svelte: svelteASTNodes },
        originalCode: code,
      });

      expect(rawSource).toBe('<div>\n\t<span>hi</span>\n</div>');
    });

    it('keeps the spaces of a string that spans lines when it wraps the children', async () => {
      const code = [
        '<script module>',
        '\timport { defineMeta } from "@storybook/svelte";',
        '\timport Card from "./Card.svelte";',
        '\tconst { Story } = defineMeta({ component: Card });',
        '</script>',
        '',
        '<Story name="Default">',
        '\t<Code value={`Error',
        '    at one`} />',
        '</Story>',
      ].join('\n');
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const component = svelteASTNodes.storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: { component, svelte: svelteASTNodes },
        originalCode: code,
      });

      expect(rawSource).toBe('<Card {...args}>\n  <Code value={`Error\n    at one`} />\n</Card>');
    });

    it('keeps a string whose closing quote starts a line, and the text of a `<pre>`', async () => {
      const code = [
        '<script module>',
        '\timport { defineMeta } from "@storybook/svelte";',
        '\timport Card from "./Card.svelte";',
        '\tconst { Story } = defineMeta({ component: Card });',
        '</script>',
        '',
        '<Story name="Default" asChild>',
        '\t<Code value={`a',
        '`} />',
        '\t<pre>',
        '    kept',
        '\t</pre>',
        '</Story>',
      ].join('\n');
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const component = svelteASTNodes.storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: { component, svelte: svelteASTNodes },
        originalCode: code,
      });

      expect(rawSource).toBe('<Code value={`a\n`} />\n<pre>\n    kept\n\t</pre>');
    });

    it('wraps the static children in the meta component', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import SampleComponent from "./SampleComponent.svelte";

          const { Story } = defineMeta({
            component: SampleComponent,
          });
        </script>

        <Story name="Default">
          <h1>Static children content</h1>
        </Story>
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(dedent`<SampleComponent {...args}>
          <h1>Static children content</h1>
        </SampleComponent>`);
    });

    it('wraps the children in a member-expression component', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import { Input } from "./input.ts";

          const { Story } = defineMeta({
            component: Input.Select,
          });
        </script>

        <Story name="Default">
          <h1>Static children content</h1>
        </Story>
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(dedent`<Input.Select {...args}>
          <h1>Static children content</h1>
        </Input.Select>`);
    });

    it('prints the content of a `template` snippet inside the story', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import SampleComponent from "./SampleComponent.svelte";

          const { Story } = defineMeta({
            component: SampleComponent,
          });
        </script>

        <Story name="Default">
          {#snippet template(args)}
            <SomeComponent {...args} />
          {/snippet}
        </Story>
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(`<SomeComponent {...args} />`);
    });

    it("inner `<Story>`'s template content takes precedence over `render` in `defineMeta`", async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          import SampleComponent from "./SampleComponent.svelte";

          const { Story } = defineMeta({
            component: SampleComponent,
          });
        </script>

        {#snippet templateForRender(args)}
          <SomeComponent wins="render" {...args} />
        {/snippet}

        <Story name="Default">
          {#snippet template(args)}
            <SomeComponent wins="inner-template" {...args} />
          {/snippet}
        </Story>
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(`<SomeComponent wins="inner-template" {...args} />`);
    });

    it('prints the static children when `defineMeta` has no component', async () => {
      const code = `
        <script module>
          import { defineMeta } from "@storybook/svelte";

          const { Story } = defineMeta({
            title: 'Templating',
          });
        </script>

        <Story name="Static template">
          <h2 data-testid="heading">Static template</h2>
          <p>This story is static</p>
        </Story>
      `;
      const ast = getSvelteAST({ code });
      const svelteASTNodes = await extractSvelteASTNodes({ ast });
      const { storyComponents } = svelteASTNodes;
      const component = storyComponents[0].component;
      const rawSource = getStoryContentRawCode({
        nodes: {
          component,
          svelte: svelteASTNodes,
        },
        originalCode: code,
      });

      expect(rawSource).toBe(dedent`<h2 data-testid="heading">Static template</h2>
          <p>This story is static</p>`);
    });
  });
});
