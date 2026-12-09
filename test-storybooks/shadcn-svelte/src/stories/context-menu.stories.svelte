<script module lang="ts">
	import * as ContextMenu from "$lib/components/ui/context-menu/index.js";
	import ClipboardPasteIcon from "@lucide/svelte/icons/clipboard-paste";
	import CopyIcon from "@lucide/svelte/icons/copy";
	import ScissorsIcon from "@lucide/svelte/icons/scissors";
	import TrashIcon from "@lucide/svelte/icons/trash";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import ShareIcon from "@lucide/svelte/icons/share";
	import preview from "../../.storybook/preview";

	/** Displays a menu of actions triggered by a right click. */
	const { Story } = preview.meta({
		title: "Components/Context Menu",
		component: ContextMenu.Root,
	});
</script>

<script lang="ts">
	let showBookmarks = $state(true);
	let showFullURLs = $state(false);
	let value = $state("pedro");

	let showBookmarksBar = $state(true);
	let showFullURLsCheckboxes = $state(false);
	let showDeveloperTools = $state(true);

	let user = $state("pedro");
	let theme = $state("light");
</script>

<Story name="Demo" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content class="w-48">
			<ContextMenu.Group>
				<ContextMenu.Item>
					Back
					<ContextMenu.Shortcut>⌘[</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item disabled>
					Forward
					<ContextMenu.Shortcut>⌘]</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Reload
					<ContextMenu.Shortcut>⌘R</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Sub>
					<ContextMenu.SubTrigger>More Tools</ContextMenu.SubTrigger>
					<ContextMenu.SubContent class="w-44">
						<ContextMenu.Group>
							<ContextMenu.Item>Save Page...</ContextMenu.Item>
							<ContextMenu.Item>Create Shortcut...</ContextMenu.Item>
							<ContextMenu.Item>Name Window...</ContextMenu.Item>
						</ContextMenu.Group>
						<ContextMenu.Separator />
						<ContextMenu.Group>
							<ContextMenu.Item>Developer Tools</ContextMenu.Item>
						</ContextMenu.Group>
						<ContextMenu.Separator />
						<ContextMenu.Group>
							<ContextMenu.Item variant="destructive">Delete</ContextMenu.Item>
						</ContextMenu.Group>
					</ContextMenu.SubContent>
				</ContextMenu.Sub>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.CheckboxItem bind:checked={showBookmarks}
					>Show Bookmarks</ContextMenu.CheckboxItem
				>
				<ContextMenu.CheckboxItem bind:checked={showFullURLs}>Show Full URLs</ContextMenu.CheckboxItem
				>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.RadioGroup bind:value>
					<ContextMenu.Label>People</ContextMenu.Label>
					<ContextMenu.RadioItem value="pedro">Pedro Duarte</ContextMenu.RadioItem>
					<ContextMenu.RadioItem value="colm">Colm Tuite</ContextMenu.RadioItem>
				</ContextMenu.RadioGroup>
			</ContextMenu.Group>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- A simple context menu with a few actions. -->
<Story name="Basic" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			<ContextMenu.Group>
				<ContextMenu.Item>Back</ContextMenu.Item>
				<ContextMenu.Item disabled>Forward</ContextMenu.Item>
				<ContextMenu.Item>Reload</ContextMenu.Item>
			</ContextMenu.Group>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- Use `ContextMenu.Sub` to nest secondary actions. -->
<Story name="Submenu" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			<ContextMenu.Group>
				<ContextMenu.Item>
					Copy
					<ContextMenu.Shortcut>⌘C</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Cut
					<ContextMenu.Shortcut>⌘X</ContextMenu.Shortcut>
				</ContextMenu.Item>
			</ContextMenu.Group>
			<ContextMenu.Sub>
				<ContextMenu.SubTrigger>More Tools</ContextMenu.SubTrigger>
				<ContextMenu.SubContent>
					<ContextMenu.Group>
						<ContextMenu.Item>Save Page...</ContextMenu.Item>
						<ContextMenu.Item>Create Shortcut...</ContextMenu.Item>
						<ContextMenu.Item>Name Window...</ContextMenu.Item>
					</ContextMenu.Group>
					<ContextMenu.Separator />
					<ContextMenu.Group>
						<ContextMenu.Item>Developer Tools</ContextMenu.Item>
					</ContextMenu.Group>
					<ContextMenu.Separator />
					<ContextMenu.Group>
						<ContextMenu.Item variant="destructive">Delete</ContextMenu.Item>
					</ContextMenu.Group>
				</ContextMenu.SubContent>
			</ContextMenu.Sub>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- Add `ContextMenu.Shortcut` to show keyboard hints. -->
<Story name="Shortcuts" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			<ContextMenu.Group>
				<ContextMenu.Item>
					Back
					<ContextMenu.Shortcut>⌘[</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item disabled>
					Forward
					<ContextMenu.Shortcut>⌘]</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Reload
					<ContextMenu.Shortcut>⌘R</ContextMenu.Shortcut>
				</ContextMenu.Item>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.Item>
					Save
					<ContextMenu.Shortcut>⌘S</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Save As...
					<ContextMenu.Shortcut>⇧⌘S</ContextMenu.Shortcut>
				</ContextMenu.Item>
			</ContextMenu.Group>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- Group related actions and separate them with dividers. -->
<Story name="Groups" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			<ContextMenu.Group>
				<ContextMenu.Label>File</ContextMenu.Label>
				<ContextMenu.Item>
					New File
					<ContextMenu.Shortcut>⌘N</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Open File
					<ContextMenu.Shortcut>⌘O</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Save
					<ContextMenu.Shortcut>⌘S</ContextMenu.Shortcut>
				</ContextMenu.Item>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.Label>Edit</ContextMenu.Label>
				<ContextMenu.Item>
					Undo
					<ContextMenu.Shortcut>⌘Z</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Redo
					<ContextMenu.Shortcut>⇧⌘Z</ContextMenu.Shortcut>
				</ContextMenu.Item>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.Item>
					Cut
					<ContextMenu.Shortcut>⌘X</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Copy
					<ContextMenu.Shortcut>⌘C</ContextMenu.Shortcut>
				</ContextMenu.Item>
				<ContextMenu.Item>
					Paste
					<ContextMenu.Shortcut>⌘V</ContextMenu.Shortcut>
				</ContextMenu.Item>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.Item variant="destructive">
					Delete
					<ContextMenu.Shortcut>⌫</ContextMenu.Shortcut>
				</ContextMenu.Item>
			</ContextMenu.Group>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- Combine icons with labels for quick scanning. -->
<Story name="Icons" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			<ContextMenu.Group>
				<ContextMenu.Item>
					<CopyIcon />
					Copy
				</ContextMenu.Item>
				<ContextMenu.Item>
					<ScissorsIcon />
					Cut
				</ContextMenu.Item>
				<ContextMenu.Item>
					<ClipboardPasteIcon />
					Paste
				</ContextMenu.Item>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.Item variant="destructive">
					<TrashIcon />
					Delete
				</ContextMenu.Item>
			</ContextMenu.Group>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- Use `ContextMenu.CheckboxItem` for toggles. -->
<Story name="Checkboxes" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			<ContextMenu.Group>
				<ContextMenu.CheckboxItem bind:checked={showBookmarksBar}>
					Show Bookmarks Bar
				</ContextMenu.CheckboxItem>
				<ContextMenu.CheckboxItem bind:checked={showFullURLsCheckboxes}
					>Show Full URLs</ContextMenu.CheckboxItem
				>
				<ContextMenu.CheckboxItem bind:checked={showDeveloperTools}>
					Show Developer Tools
				</ContextMenu.CheckboxItem>
			</ContextMenu.Group>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- Use `ContextMenu.RadioItem` for exclusive choices. -->
<Story name="Radio" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			<ContextMenu.Group>
				<ContextMenu.Label>People</ContextMenu.Label>
				<ContextMenu.RadioGroup bind:value={user}>
					<ContextMenu.RadioItem value="pedro">Pedro Duarte</ContextMenu.RadioItem>
					<ContextMenu.RadioItem value="colm">Colm Tuite</ContextMenu.RadioItem>
				</ContextMenu.RadioGroup>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.Label>Theme</ContextMenu.Label>
				<ContextMenu.RadioGroup bind:value={theme}>
					<ContextMenu.RadioItem value="light">Light</ContextMenu.RadioItem>
					<ContextMenu.RadioItem value="dark">Dark</ContextMenu.RadioItem>
					<ContextMenu.RadioItem value="system">System</ContextMenu.RadioItem>
				</ContextMenu.RadioGroup>
			</ContextMenu.Group>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- Use `variant="destructive"` to style the menu item as destructive. -->
<Story name="Destructive" asChild>
	<ContextMenu.Root>
		<ContextMenu.Trigger
			class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
		>
			<span class="hidden pointer-fine:inline-block">Right click here</span>
			<span class="hidden pointer-coarse:inline-block">Long press here</span>
		</ContextMenu.Trigger>
		<ContextMenu.Content>
			<ContextMenu.Group>
				<ContextMenu.Item>
					<PencilIcon />
					Edit
				</ContextMenu.Item>
				<ContextMenu.Item>
					<ShareIcon />
					Share
				</ContextMenu.Item>
			</ContextMenu.Group>
			<ContextMenu.Separator />
			<ContextMenu.Group>
				<ContextMenu.Item variant="destructive">
					<TrashIcon />
					Delete
				</ContextMenu.Item>
			</ContextMenu.Group>
		</ContextMenu.Content>
	</ContextMenu.Root>
</Story>

<!-- Control submenu placement with `side` and `align` props. -->
<Story name="Sides" asChild>
	<div class="grid w-full max-w-sm grid-cols-2 gap-4">
		<ContextMenu.Root>
			<ContextMenu.Trigger
				class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click (top)</span>
				<span class="hidden pointer-coarse:inline-block">Long press (top)</span>
			</ContextMenu.Trigger>
			<ContextMenu.Content side="top">
				<ContextMenu.Group>
					<ContextMenu.Item>Back</ContextMenu.Item>
					<ContextMenu.Item>Forward</ContextMenu.Item>
					<ContextMenu.Item>Reload</ContextMenu.Item>
				</ContextMenu.Group>
			</ContextMenu.Content>
		</ContextMenu.Root>
		<ContextMenu.Root>
			<ContextMenu.Trigger
				class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click (right)</span>
				<span class="hidden pointer-coarse:inline-block">Long press (right)</span>
			</ContextMenu.Trigger>
			<ContextMenu.Content side="right">
				<ContextMenu.Group>
					<ContextMenu.Item>Back</ContextMenu.Item>
					<ContextMenu.Item>Forward</ContextMenu.Item>
					<ContextMenu.Item>Reload</ContextMenu.Item>
				</ContextMenu.Group>
			</ContextMenu.Content>
		</ContextMenu.Root>
		<ContextMenu.Root>
			<ContextMenu.Trigger
				class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click (bottom)</span>
				<span class="hidden pointer-coarse:inline-block">Long press (bottom)</span>
			</ContextMenu.Trigger>
			<ContextMenu.Content side="bottom">
				<ContextMenu.Group>
					<ContextMenu.Item>Back</ContextMenu.Item>
					<ContextMenu.Item>Forward</ContextMenu.Item>
					<ContextMenu.Item>Reload</ContextMenu.Item>
				</ContextMenu.Group>
			</ContextMenu.Content>
		</ContextMenu.Root>
		<ContextMenu.Root>
			<ContextMenu.Trigger
				class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click (left)</span>
				<span class="hidden pointer-coarse:inline-block">Long press (left)</span>
			</ContextMenu.Trigger>
			<ContextMenu.Content side="left">
				<ContextMenu.Group>
					<ContextMenu.Item>Back</ContextMenu.Item>
					<ContextMenu.Item>Forward</ContextMenu.Item>
					<ContextMenu.Item>Reload</ContextMenu.Item>
				</ContextMenu.Group>
			</ContextMenu.Content>
		</ContextMenu.Root>
	</div>
</Story>
