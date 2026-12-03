<script setup lang="ts">
defineProps<{ heading?: string }>();
</script>

<template lang="pug">
section
  h2 {{ heading }}
  // @slot Rendered above the content.
  slot(name="header")
  ul
    li
      slot(name="item" :entry="heading")
</template>
