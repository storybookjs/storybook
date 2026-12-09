<script module lang="ts">
	import FileCodeIcon from "@lucide/svelte/icons/file-code";
	import XIcon from "@lucide/svelte/icons/x";
	import * as Attachment from "$lib/components/ui/attachment/index.js";
	import { Spinner } from "$lib/components/ui/spinner/index.js";
	import CheckIcon from "@lucide/svelte/icons/check";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import FileWarningIcon from "@lucide/svelte/icons/file-warning";
	import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
	import TableIcon from "@lucide/svelte/icons/table";
	import CopyIcon from "@lucide/svelte/icons/copy";
	import FileSearchIcon from "@lucide/svelte/icons/file-search";
	import * as Dialog from "$lib/components/ui/dialog/index.js";
	import preview from "../../.storybook/preview";

	/** Displays a file or image attachment with media, metadata, upload state, and actions. */
	const { Story } = preview.meta({
		title: "Components/Attachment",
		component: Attachment.Root,
	});
</script>

<Story name="Demo" asChild>
	<div class="mx-auto flex w-full max-w-sm flex-col gap-3 py-12">
		<Attachment.Group>
			<Attachment.Root orientation="vertical">
				<Attachment.Media variant="image">
					<img
						src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80"
						alt="Workspace"
					/>
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>workspace.png</Attachment.Title>
					<Attachment.Description>PNG · 820 KB</Attachment.Description>
				</Attachment.Content>
			</Attachment.Root>
			<Attachment.Root orientation="vertical">
				<Attachment.Media variant="image">
					<img
						src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&auto=format&fit=crop&q=80"
						alt="Desk"
					/>
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>desk-reference.jpg</Attachment.Title>
					<Attachment.Description>JPG · 1.1 MB</Attachment.Description>
				</Attachment.Content>
			</Attachment.Root>
			<Attachment.Root orientation="vertical">
				<Attachment.Media variant="image">
					<img
						src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&auto=format&fit=crop&q=80"
						alt="Office"
					/>
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>office-reference.jpg</Attachment.Title>
					<Attachment.Description>JPG · 940 KB</Attachment.Description>
				</Attachment.Content>
			</Attachment.Root>
		</Attachment.Group>
		<Attachment.Root state="uploading" class="w-full">
			<Attachment.Media>
				<Spinner />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>sales-dashboard.pdf</Attachment.Title>
				<Attachment.Description>Uploading · 64%</Attachment.Description>
			</Attachment.Content>
			<Attachment.Actions>
				<Attachment.Action aria-label="Cancel upload">
					<XIcon />
				</Attachment.Action>
			</Attachment.Actions>
		</Attachment.Root>
		<Attachment.Root class="w-full">
			<Attachment.Media>
				<FileCodeIcon />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>message-renderer.tsx</Attachment.Title>
				<Attachment.Description>TypeScript · 12 KB</Attachment.Description>
			</Attachment.Content>
			<Attachment.Actions>
				<Attachment.Action aria-label="Remove message-renderer.tsx">
					<XIcon />
				</Attachment.Action>
			</Attachment.Actions>
		</Attachment.Root>
	</div>
</Story>

<!-- Set `variant="image"` on `Attachment.Media` and render an `<img>` inside it. Use `orientation="vertical"` to stack the media above the content. -->
<Story name="Image" asChild>
	<div class="mx-auto w-full max-w-sm py-12">
		<Attachment.Group class="w-full">
			<Attachment.Root orientation="vertical">
				<Attachment.Media variant="image">
					<img
						src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80"
						alt="Workspace"
					/>
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>workspace.png</Attachment.Title>
					<Attachment.Description>PNG · 820 KB</Attachment.Description>
				</Attachment.Content>
				<Attachment.Actions>
					<Attachment.Action aria-label="Remove workspace.png">
						<XIcon />
					</Attachment.Action>
				</Attachment.Actions>
				<Attachment.Trigger>
					{#snippet child({ props })}
						<a
							href="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80"
							target="_blank"
							rel="noreferrer"
							aria-label="Open workspace.png"
							{...props}
						></a>
					{/snippet}
				</Attachment.Trigger>
			</Attachment.Root>
			<Attachment.Root orientation="vertical">
				<Attachment.Media variant="image">
					<img
						src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&auto=format&fit=crop&q=80"
						alt="Desk"
					/>
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>desk-reference.jpg</Attachment.Title>
					<Attachment.Description>JPG · 1.1 MB</Attachment.Description>
				</Attachment.Content>
				<Attachment.Actions>
					<Attachment.Action aria-label="Remove desk-reference.jpg">
						<XIcon />
					</Attachment.Action>
				</Attachment.Actions>
				<Attachment.Trigger>
					{#snippet child({ props })}
						<a
							href="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&auto=format&fit=crop&q=80"
							target="_blank"
							rel="noreferrer"
							aria-label="Open desk-reference.jpg"
							{...props}
						></a>
					{/snippet}
				</Attachment.Trigger>
			</Attachment.Root>
			<Attachment.Root orientation="vertical">
				<Attachment.Media variant="image">
					<img
						src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&auto=format&fit=crop&q=80"
						alt="Office"
					/>
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>office-reference.jpg</Attachment.Title>
					<Attachment.Description>JPG · 940 KB</Attachment.Description>
				</Attachment.Content>
				<Attachment.Actions>
					<Attachment.Action aria-label="Remove office-reference.jpg">
						<XIcon />
					</Attachment.Action>
				</Attachment.Actions>
				<Attachment.Trigger>
					{#snippet child({ props })}
						<a
							href="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&auto=format&fit=crop&q=80"
							target="_blank"
							rel="noreferrer"
							aria-label="Open office-reference.jpg"
							{...props}
						></a>
					{/snippet}
				</Attachment.Trigger>
			</Attachment.Root>
		</Attachment.Group>
	</div>
</Story>

<!-- Set `state` to reflect the upload lifecycle. `uploading` and `processing` shimmer the title, and `error` switches to a destructive treatment. -->
<Story name="States" asChild>
	<div class="mx-auto flex w-full max-w-sm flex-col gap-2 py-12">
		<Attachment.Root state="idle" class="w-full">
			<Attachment.Media>
				<ClockIcon />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>selected-file.pdf</Attachment.Title>
				<Attachment.Description>Ready to upload</Attachment.Description>
			</Attachment.Content>
			<Attachment.Actions>
				<Attachment.Action aria-label="Remove selected-file.pdf">
					<XIcon />
				</Attachment.Action>
			</Attachment.Actions>
		</Attachment.Root>
		<Attachment.Root state="uploading" class="w-full">
			<Attachment.Media>
				<Spinner />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>design-system.zip</Attachment.Title>
				<Attachment.Description>Uploading · 64%</Attachment.Description>
			</Attachment.Content>
			<Attachment.Actions>
				<Attachment.Action aria-label="Cancel upload">
					<XIcon />
				</Attachment.Action>
			</Attachment.Actions>
		</Attachment.Root>
		<Attachment.Root state="processing" class="w-full">
			<Attachment.Media>
				<FileTextIcon />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>market-research.pdf</Attachment.Title>
				<Attachment.Description>Processing document</Attachment.Description>
			</Attachment.Content>
			<Attachment.Actions>
				<Attachment.Action aria-label="Remove market-research.pdf">
					<XIcon />
				</Attachment.Action>
			</Attachment.Actions>
		</Attachment.Root>
		<Attachment.Root state="error" class="w-full">
			<Attachment.Media>
				<FileWarningIcon />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>financial-model.xlsx</Attachment.Title>
				<Attachment.Description>Upload failed. Try again.</Attachment.Description>
			</Attachment.Content>
			<Attachment.Actions>
				<Attachment.Action aria-label="Retry upload">
					<RefreshCwIcon />
				</Attachment.Action>
				<Attachment.Action aria-label="Remove financial-model.xlsx">
					<XIcon />
				</Attachment.Action>
			</Attachment.Actions>
		</Attachment.Root>
		<Attachment.Root state="done" class="w-full">
			<Attachment.Media>
				<CheckIcon />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>uploaded-report.pdf</Attachment.Title>
				<Attachment.Description>Uploaded · 1.8 MB</Attachment.Description>
			</Attachment.Content>
			<Attachment.Actions>
				<Attachment.Action aria-label="Remove uploaded-report.pdf">
					<XIcon />
				</Attachment.Action>
			</Attachment.Actions>
		</Attachment.Root>
	</div>
</Story>

<!-- Use `size` to switch between `default`, `sm`, and `xs`. -->
<Story name="Sizes" asChild>
	<div class="mx-auto flex w-full max-w-sm flex-col gap-3 py-12">
		<Attachment.Root size="default" class="w-full">
			<Attachment.Media>
				<FileTextIcon />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>Default attachment</Attachment.Title>
				<Attachment.Description>PDF · 2.4 MB</Attachment.Description>
			</Attachment.Content>
		</Attachment.Root>
		<Attachment.Root size="sm" class="w-full">
			<Attachment.Media>
				<FileTextIcon />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>Small attachment</Attachment.Title>
				<Attachment.Description>PDF · 2.4 MB</Attachment.Description>
			</Attachment.Content>
		</Attachment.Root>
		<Attachment.Root size="xs" class="w-full">
			<Attachment.Media>
				<FileTextIcon />
			</Attachment.Media>
			<Attachment.Content>
				<Attachment.Title>Extra small attachment</Attachment.Title>
			</Attachment.Content>
		</Attachment.Root>
	</div>
</Story>

<!-- Wrap attachments in `Attachment.Group` to lay them out in a horizontally scrollable, snapping row with an edge fade. -->
<Story name="Group" asChild>
	<div class="mx-auto w-full max-w-sm py-12">
		<Attachment.Group class="w-full">
			<Attachment.Root class="w-64">
				<Attachment.Media>
					<FileTextIcon />
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>briefing-notes.pdf</Attachment.Title>
					<Attachment.Description>PDF · 1.4 MB</Attachment.Description>
				</Attachment.Content>
				<Attachment.Actions>
					<Attachment.Action aria-label="Remove briefing-notes.pdf">
						<XIcon />
					</Attachment.Action>
				</Attachment.Actions>
			</Attachment.Root>
			<Attachment.Root class="w-64">
				<Attachment.Media variant="image">
					<img
						src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80"
						alt="workspace.png"
					/>
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>workspace.png</Attachment.Title>
					<Attachment.Description>PNG · 820 KB</Attachment.Description>
				</Attachment.Content>
				<Attachment.Actions>
					<Attachment.Action aria-label="Remove workspace.png">
						<XIcon />
					</Attachment.Action>
				</Attachment.Actions>
			</Attachment.Root>
			<Attachment.Root class="w-64">
				<Attachment.Media>
					<TableIcon />
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>customers.csv</Attachment.Title>
					<Attachment.Description>CSV · 18 KB</Attachment.Description>
				</Attachment.Content>
				<Attachment.Actions>
					<Attachment.Action aria-label="Remove customers.csv">
						<XIcon />
					</Attachment.Action>
				</Attachment.Actions>
			</Attachment.Root>
			<Attachment.Root class="w-64">
				<Attachment.Media>
					<FileCodeIcon />
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>renderer.tsx</Attachment.Title>
					<Attachment.Description>TSX · 12 KB</Attachment.Description>
				</Attachment.Content>
				<Attachment.Actions>
					<Attachment.Action aria-label="Remove renderer.tsx">
						<XIcon />
					</Attachment.Action>
				</Attachment.Actions>
			</Attachment.Root>
		</Attachment.Group>
	</div>
</Story>

<!-- Add an `Attachment.Trigger` to make the whole card open a link or dialog. It fills the card behind the actions, so the actions stay clickable. -->
<Story name="Trigger" asChild>
	<div class="mx-auto w-full max-w-sm py-12">
		<Dialog.Root>
			<Attachment.Root class="w-full">
				<Attachment.Media>
					<FileSearchIcon />
				</Attachment.Media>
				<Attachment.Content>
					<Attachment.Title>research-summary.pdf</Attachment.Title>
					<Attachment.Description>Open preview dialog</Attachment.Description>
				</Attachment.Content>
				<Attachment.Actions>
					<Attachment.Action aria-label="Copy link">
						<CopyIcon />
					</Attachment.Action>
					<Attachment.Action aria-label="Remove research-summary.pdf">
						<XIcon />
					</Attachment.Action>
				</Attachment.Actions>
				<Dialog.Trigger>
					{#snippet child({ props })}
						<Attachment.Trigger {...props} aria-label="Preview research-summary.pdf" />
					{/snippet}
				</Dialog.Trigger>
			</Attachment.Root>
			<Dialog.Content class="sm:max-w-md">
				<Dialog.Header>
					<Dialog.Title>research-summary.pdf</Dialog.Title>
					<Dialog.Description>
						The attachment trigger fills the card and opens the dialog, while the actions stay
						independently clickable above it.
					</Dialog.Description>
				</Dialog.Header>
			</Dialog.Content>
		</Dialog.Root>
	</div>
</Story>
