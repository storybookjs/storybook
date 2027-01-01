<script setup lang="ts">
import type { Emits } from '#fixture-types/emits';
import type { BaseProps } from '#fixture-types/base.vue';

defineProps<BaseProps>();
defineEmits<Emits>();
</script>

<template>
  <button type="button" />
</template>
