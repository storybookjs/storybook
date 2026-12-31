<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
  emits: {
    /** Fired with the submitted value. */
    submit: (value: string) => value.length > 0,
    /**
     * Internal reset signal.
     *
     * @ignore
     */
    reset: null,
  },
});
</script>

<template>
  <form />
</template>
