<script setup lang="ts">
// A button as shadcn-vue writes one: its props are the variants of cva's `VariantProps`, which
// may each also be `null`, and a `class` of its own that it merges with the variant's classes.
import type { HTMLAttributes } from 'vue';

import { type ButtonVariants, buttonVariants } from './button-variants.ts';

interface Props {
  /** The look of the button. */
  variant?: ButtonVariants['variant'];
  /** The size of the button. */
  size?: ButtonVariants['size'];
  /** Whether the button sits inset. */
  inset?: ButtonVariants['inset'];
  /** Classes added to those of the variants. */
  class?: HTMLAttributes['class'];
}

const props = defineProps<Props>();
</script>

<template>
  <button
    :class="[
      buttonVariants({ variant: props.variant, size: props.size, inset: props.inset }),
      props.class,
    ]"
  >
    <slot />
  </button>
</template>
