<!--
  @component
  A button a story can name.
-->
<script lang="ts">
  let {
    label,
    size = 'medium',
    disabled = false,
  }: {
    /** The text of the button. */
    label: string;
    /** How large the button is. */
    size?: 'small' | 'medium' | 'large';
    disabled?: boolean;
  } = $props();
</script>

<button class={size} {disabled}>{label}</button>
