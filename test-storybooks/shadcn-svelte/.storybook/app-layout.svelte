<script lang="ts">
	import { ModeWatcher } from "mode-watcher";
	import type { Snippet } from "svelte";
	import { Toaster } from "$lib/components/ui/sonner/index.js";
	import * as Tooltip from "$lib/components/ui/tooltip/index.js";

	let { children }: { children: Snippet } = $props();
</script>

<!-- What the layout of shadcn-svelte's docs mounts around every example. -->
<ModeWatcher defaultMode="system" disableTransitions />
<Tooltip.Provider>
	<Toaster position="top-center" />
	{@render children()}
</Tooltip.Provider>
