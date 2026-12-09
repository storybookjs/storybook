<script module>
  // A value of the markup, in a signal of its own: an edit re-runs only what reads a value it
  // changed, so a child keeps what it made of the others, such as the item it opened itself.
  class Hole {
    value = $state.raw();
  }
</script>

<script>
  const { Markup, args, holes, onError } = $props();

  const cells = [];
  const values = new Proxy([], { get: (_, index) => cells[index]?.value });
  const fill = () =>
    holes.forEach((value, index) => {
      const cell = (cells[index] ??= new Hole());
      if (JSON.stringify(value) !== JSON.stringify(cell.value)) {
        cell.value = value;
      }
    });
  fill();

  // A boundary that caught an error draws nothing again until it is reset, so the next draw resets it.
  let reset;
  $effect.pre(() => {
    void [Markup, args];
    fill();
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
  <Markup {args} __sbHoles={values} />
</svelte:boundary>
