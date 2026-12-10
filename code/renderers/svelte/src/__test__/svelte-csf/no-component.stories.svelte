<script module lang="ts">
  import { defineMeta } from '@storybook/svelte';

  import Example from './example.svelte';

  const { Story } = defineMeta({ title: 'No component' });
</script>

<Story name="Plain children">
  <Example>Label</Example>
</Story>

<Story name="Empty" asChild />
