<script module lang="ts">
  import { defineMeta } from '@storybook/svelte';

  import Button from './Button.svelte';
  import Icon from './Icon.svelte';
  import * as UI from './ui';

  const { Story } = defineMeta({ component: Button });
</script>

<script lang="ts">
  import Icon from './Card.svelte';
  import { Icon as Glyph } from './ui';
</script>

<Story name="Primary" args={{ label: 'Save' }} />

<Story name="In a card">
  <UI.Card title="Card">
    <Icon title="Named by the instance script" />
    <Glyph name="star" />
  </UI.Card>
</Story>
