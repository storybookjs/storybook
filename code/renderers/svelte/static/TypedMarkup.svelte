<script>
  const { Markup, args, onError } = $props();
</script>

<!-- A boundary that caught an error draws nothing again, so each edit has its own. -->
{#key Markup}
  <svelte:boundary onerror={onError}>
    <Markup {args} />
  </svelte:boundary>
{/key}
