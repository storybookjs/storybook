<script module>
  // A value of the markup, in a signal of its own: an edit re-runs only what reads a value it
  // changed, so a child keeps what it made of the others, such as the item it opened itself.
  // The props a component is given as values have a signal each, and one for which there are.
  class Hole {
    value = $state.raw();
    record = $state({});
  }
</script>

<script>
  import { untrack } from 'svelte';

  const { Markup, args, holes, onError } = $props();

  const cells = [];
  const values = new Proxy([], { get: (_, index) => cells[index]?.value });
  const fill = () =>
    untrack(() =>
      holes.forEach((hole, index) => {
        const cell = (cells[index] ??= new Hole());
        if ('props' in hole) {
          const { record } = cell;
          for (const key of Object.keys(record)) {
            if (!(key in hole.props)) {
              delete record[key];
            }
          }
          for (const [key, prop] of Object.entries(hole.props)) {
            if (!Object.is(record[key], prop)) {
              record[key] = prop;
            }
          }
          if (cell.value !== record) {
            cell.value = record;
          }
        } else if (
          typeof hole.value === 'object' && hole.value
            ? JSON.stringify(hole.value) !== JSON.stringify(cell.value)
            : !Object.is(hole.value, cell.value)
        ) {
          cell.value = hole.value;
        }
      })
    );
  fill();
  // The markup drawn: a new one only once its values are in, so its components start with them.
  let Drawn = $state.raw(Markup);

  // A boundary that caught an error draws nothing again until it is reset, so the next draw resets it.
  let reset;
  $effect.pre(() => {
    void [args, holes];
    fill();
    Drawn = Markup;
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
  <Drawn {args} __sbHoles={values} />
</svelte:boundary>
