<script setup lang="ts">
export type BaseEmits = {
  /** Fired when the panel closes. */
  close: [];
};

export type BaseProps = {
  /** Panel title. */
  title?: string;
};

defineProps<BaseProps>();
defineEmits<BaseEmits>();
</script>

<template>
  <div />
</template>
