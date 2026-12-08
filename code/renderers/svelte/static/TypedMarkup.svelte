<script>
  const { Markup, args, onError } = $props();
</script>

<svelte:boundary onerror={onError}>
  <Markup {args} />
</svelte:boundary>
