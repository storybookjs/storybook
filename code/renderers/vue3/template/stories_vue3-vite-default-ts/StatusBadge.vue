<script setup lang="ts">
defineProps<{
  /** What the badge says. */
  label: string;
  /** How much the badge stands out. */
  tone?: 'neutral' | 'info' | 'warning';
  /** A number after the label. */
  count?: number;
  /** Whether the badge can be dismissed. */
  dismissible?: boolean;
}>();

defineEmits<{
  /** The badge was dismissed. */
  dismiss: [];
}>();
</script>

<template>
  <span :class="['status-badge', `status-badge--${tone ?? 'neutral'}`]">
    {{ label }}
    <b v-if="count !== undefined">{{ count }}</b>
    <button v-if="dismissible" type="button" aria-label="Dismiss" @click="$emit('dismiss')">
      ×
    </button>
  </span>
</template>

<style scoped>
.status-badge {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  margin: 4px;
  padding: 2px 10px;
  border-radius: 999px;
  font: 13px/20px sans-serif;
  background: #eef0f2;
  color: #2e3438;
}
.status-badge--info {
  background: #dbecff;
  color: #0b4f9c;
}
.status-badge--warning {
  background: #fff0c2;
  color: #7a5200;
}
.status-badge button {
  border: 0;
  background: none;
  cursor: pointer;
  font: inherit;
  color: inherit;
}
</style>
