<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    children: Snippet;
  }
  let { title, children }: Props = $props();
  let open = $state(false);
</script>

<button class="toggle" onclick={() => (open = !open)}>{title}</button>
{#if open}
  <section>{@render children()}</section>
{/if}
