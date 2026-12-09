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

  const { Markup, args, holes, spreads, onError } = $props();

  const cells = [];
  const values = new Proxy([], { get: (_, index) => cells[index]?.value });
  const fill = () =>
    untrack(() =>
      holes.forEach((value, index) => {
        const cell = (cells[index] ??= new Hole());
        if (spreads.includes(index)) {
          const { record } = cell;
          for (const key of Object.keys(record)) {
            if (!(key in value)) {
              delete record[key];
            }
          }
          for (const [key, prop] of Object.entries(value)) {
            if (!Object.is(record[key], prop)) {
              record[key] = prop;
            }
          }
          if (cell.value !== record) {
            cell.value = record;
          }
        } else if (
          typeof value === 'object' && value
            ? JSON.stringify(value) !== JSON.stringify(cell.value)
            : !Object.is(value, cell.value)
        ) {
          cell.value = value;
        }
      })
    );
  fill();
  // The markup drawn: a new one only once its values are in, so its components start with them.
  let Drawn = $state.raw(Markup);

  // A boundary that caught an error draws nothing again until it is reset, so the next draw resets it.
  let reset;
  $effect.pre(() => {
    void [args, holes, spreads];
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
