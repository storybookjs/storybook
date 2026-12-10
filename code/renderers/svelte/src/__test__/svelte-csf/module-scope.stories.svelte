<script module lang="ts">
  import { defineMeta } from '@storybook/svelte';
  import Example from './example.svelte';

  const { Story } = defineMeta({ component: Example });
</script>

<script lang="ts">
  import Button from './button.svelte';

  let count = $state(0);
</script>

<Story name="Default">
  <Button onclick={() => count++}>{count}</Button>
</Story>
