<script>
  const { Markup, args, holes, onError } = $props();

  // A boundary that caught an error draws nothing again until it is reset, so the next draw resets it.
  let reset;
  $effect.pre(() => {
    void [Markup, args, holes];
    const again = reset;
    reset = undefined;
    again?.();
  });
</script>

<svelte:boundary
  onerror={(error, again) => {
    reset = again;
    onError(error);
  }}
>
  <Markup {args} __sbHoles={holes} />
</svelte:boundary>
