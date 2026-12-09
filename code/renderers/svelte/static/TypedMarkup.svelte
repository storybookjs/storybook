<script>
  const { Markup, args, onError } = $props();
</script>

<!-- A boundary that caught an error never draws again, so each edit has its own. -->
{#key Markup}
  <svelte:boundary onerror={(error) => onError(error)}>
    <Markup {args} />
  </svelte:boundary>
{/key}
