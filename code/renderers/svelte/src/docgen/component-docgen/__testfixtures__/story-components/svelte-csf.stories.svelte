<script module lang="ts">
  import { defineMeta } from '@storybook/svelte';

  import Button from './Button.svelte';
  import * as UI from './ui';

  const { Story } = defineMeta({ component: Button });
</script>

<script lang="ts">
  import { Icon as Glyph } from './ui';
</script>

<Story name="Primary" args={{ label: 'Save' }} />

<Story name="In a card">
  <UI.Card title="Card">
    <Glyph name="star" />
  </UI.Card>
</Story>
