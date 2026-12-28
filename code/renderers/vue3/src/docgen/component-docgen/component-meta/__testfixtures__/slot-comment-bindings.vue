<script setup lang="ts">
defineProps<{ entry?: { label: string } }>();
</script>

<template>
  <ul>
    <!--
      @slot Renders one entry.
      @binding {{ label: string }} entry The rendered entry.
    -->
    <slot name="item" :entry="entry" :index="0" />
  </ul>
</template>
