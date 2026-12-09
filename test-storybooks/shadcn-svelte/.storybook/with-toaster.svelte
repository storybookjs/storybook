<script lang="ts">
	import type { Snippet } from "svelte";
	import { Toaster } from "$lib/components/ui/sonner/index.js";

	let { children }: { children: Snippet } = $props();
</script>

<!-- Stories that show a toast need the toaster an app mounts once in its root layout. -->
{@render children()}
<Toaster />
