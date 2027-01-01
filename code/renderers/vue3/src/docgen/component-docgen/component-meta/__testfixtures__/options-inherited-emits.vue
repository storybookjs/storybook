<script lang="ts">
import { defineComponent } from 'vue';

import { closable } from './closable-mixin';

const Base = defineComponent({ emits: ['based'] });

export default defineComponent({
  extends: Base,
  mixins: [closable],
  emits: ['saved'],
  methods: {
    save(): void {
      /** Fired once the value is stored. */
      this.$emit('saved');
    },
  },
});
</script>

<template>
  <button type="button" @click="save" />
</template>
