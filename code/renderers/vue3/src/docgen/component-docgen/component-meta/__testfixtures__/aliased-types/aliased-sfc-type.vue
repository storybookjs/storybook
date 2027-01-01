<script setup lang="ts">
import type { BaseEmits } from '#fixture-types/base.vue';

defineEmits<BaseEmits>();
</script>

<template>
  <div>
    <slot name="footer" />
  </div>
</template>
