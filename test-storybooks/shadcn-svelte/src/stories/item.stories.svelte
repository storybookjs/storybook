<script module lang="ts">
	import BadgeCheckIcon from "@lucide/svelte/icons/badge-check";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import * as Item from "$lib/components/ui/item/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import InboxIcon from "@lucide/svelte/icons/inbox";
	import ShieldAlertIcon from "@lucide/svelte/icons/shield-alert";
	import Plus from "@lucide/svelte/icons/plus";
	import * as Avatar from "$lib/components/ui/avatar/index.js";
	import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
	import ChevronDown from "@lucide/svelte/icons/chevron-down";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
	import preview from "../../.storybook/preview";

	/** A versatile component for displaying content with media, title, description, and actions. */
	const { Story } = preview.meta({
		title: "Components/Item",
		component: Item.Root,
	});
</script>

<Story name="Demo" asChild>
	<div class="flex w-full max-w-md flex-col gap-6">
		<Item.Root variant="outline">
			<Item.Content>
				<Item.Title>Basic Item</Item.Title>
				<Item.Description>A simple item with title and description.</Item.Description>
			</Item.Content>
			<Item.Actions>
				<Button variant="outline" size="sm">Action</Button>
			</Item.Actions>
		</Item.Root>
		<Item.Root variant="outline" size="sm">
			{#snippet child({ props })}
				<a href="##" {...props}>
					<Item.Media>
						<BadgeCheckIcon class="size-5" />
					</Item.Media>
					<Item.Content>
						<Item.Title>Your profile has been verified.</Item.Title>
					</Item.Content>
					<Item.Actions>
						<ChevronRightIcon class="size-4" />
					</Item.Actions>
				</a>
			{/snippet}
		</Item.Root>
	</div>
</Story>

<!-- Use the `variant` prop to change the visual style of the item. -->
<Story name="Variant" asChild>
	<div class="flex w-full max-w-md flex-col gap-6">
		<Item.Root>
			<Item.Media variant="icon">
				<InboxIcon />
			</Item.Media>
			<Item.Content>
				<Item.Title>Default Variant</Item.Title>
				<Item.Description>Transparent background with no border.</Item.Description>
			</Item.Content>
		</Item.Root>
		<Item.Root variant="outline">
			<Item.Media variant="icon">
				<InboxIcon />
			</Item.Media>
			<Item.Content>
				<Item.Title>Outline Variant</Item.Title>
				<Item.Description>Outlined style with a visible border.</Item.Description>
			</Item.Content>
		</Item.Root>
		<Item.Root variant="muted">
			<Item.Media variant="icon">
				<InboxIcon />
			</Item.Media>
			<Item.Content>
				<Item.Title>Muted Variant</Item.Title>
				<Item.Description>Muted background for secondary content.</Item.Description>
			</Item.Content>
		</Item.Root>
	</div>
</Story>

<!-- Use the `size` prop to change the size of the item. Available sizes are `default`, `sm`, and `xs`. -->
<Story name="Size" asChild>
	<div class="flex w-full max-w-md flex-col gap-6">
		<Item.Root variant="outline">
			<Item.Media variant="icon">
				<InboxIcon />
			</Item.Media>
			<Item.Content>
				<Item.Title>Default Size</Item.Title>
				<Item.Description>The standard size for most use cases.</Item.Description>
			</Item.Content>
		</Item.Root>
		<Item.Root variant="outline" size="sm">
			<Item.Media variant="icon">
				<InboxIcon />
			</Item.Media>
			<Item.Content>
				<Item.Title>Small Size</Item.Title>
				<Item.Description>A compact size for dense layouts.</Item.Description>
			</Item.Content>
		</Item.Root>
		<Item.Root variant="outline" size="xs">
			<Item.Media variant="icon">
				<InboxIcon />
			</Item.Media>
			<Item.Content>
				<Item.Title>Extra Small Size</Item.Title>
				<Item.Description>The most compact size available.</Item.Description>
			</Item.Content>
		</Item.Root>
	</div>
</Story>

<!-- Use `Item.Media` with `variant="icon"` to display an icon. -->
<Story name="Icon" asChild>
	<div class="flex w-full max-w-lg flex-col gap-6">
		<Item.Root variant="outline">
			<Item.Media variant="icon">
				<ShieldAlertIcon />
			</Item.Media>
			<Item.Content>
				<Item.Title>Security Alert</Item.Title>
				<Item.Description>New login detected from unknown device.</Item.Description>
			</Item.Content>
			<Item.Actions>
				<Button size="sm" variant="outline">Review</Button>
			</Item.Actions>
		</Item.Root>
	</div>
</Story>

<!-- You can use `Item.Media` with `variant="avatar"` to display an avatar. -->
<Story name="Avatar" asChild>
	<div class="flex w-full max-w-lg flex-col gap-6">
		<Item.Root variant="outline">
			<Item.Media>
				<Avatar.Root class="size-10">
					<Avatar.Image src="https://github.com/evilrabbit.png" />
					<Avatar.Fallback>ER</Avatar.Fallback>
				</Avatar.Root>
			</Item.Media>
			<Item.Content>
				<Item.Title>Evil Rabbit</Item.Title>
				<Item.Description>Last seen 5 months ago</Item.Description>
			</Item.Content>
			<Item.Actions>
				<Button size="icon-sm" variant="outline" class="rounded-full" aria-label="Invite">
					<Plus />
				</Button>
			</Item.Actions>
		</Item.Root>
		<Item.Root variant="outline">
			<Item.Media>
				<div
					class="flex -space-x-2 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background *:data-[slot=avatar]:grayscale"
				>
					<Avatar.Root class="hidden sm:flex">
						<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
						<Avatar.Fallback>CN</Avatar.Fallback>
					</Avatar.Root>
					<Avatar.Root class="hidden sm:flex">
						<Avatar.Image src="https://github.com/maxleiter.png" alt="@maxleiter" />
						<Avatar.Fallback>LR</Avatar.Fallback>
					</Avatar.Root>
					<Avatar.Root>
						<Avatar.Image src="https://github.com/evilrabbit.png" alt="@evilrabbit" />
						<Avatar.Fallback>ER</Avatar.Fallback>
					</Avatar.Root>
				</div>
			</Item.Media>
			<Item.Content>
				<Item.Title>No Team Members</Item.Title>
				<Item.Description>Invite your team to collaborate on this project.</Item.Description>
			</Item.Content>
			<Item.Actions>
				<Button size="sm" variant="outline">Invite</Button>
			</Item.Actions>
		</Item.Root>
	</div>
</Story>

<!-- Use `Item.Media` with `variant="image"` to display an image. -->
<Story name="Image" asChild>
	<div class="flex w-full max-w-md flex-col gap-6">
		<Item.Group class="gap-4">
			<Item.Root variant="outline" role="listitem">
				{#snippet child({ props })}
					<a href="##" {...props}>
						<Item.Media variant="image">
							<img
								src="https://avatar.vercel.sh/Midnight City Lights"
								alt="Midnight City Lights"
								width={32}
								height={32}
								class="object-cover grayscale"
							/>
						</Item.Media>
						<Item.Content>
							<Item.Title class="line-clamp-1">
								Midnight City Lights -
								<span class="text-muted-foreground">Electric Nights</span>
							</Item.Title>
							<Item.Description>Neon Dreams</Item.Description>
						</Item.Content>
						<Item.Content class="flex-none text-center">
							<Item.Description>3:45</Item.Description>
						</Item.Content>
					</a>
				{/snippet}
			</Item.Root>
			<Item.Root variant="outline" role="listitem">
				{#snippet child({ props })}
					<a href="##" {...props}>
						<Item.Media variant="image">
							<img
								src="https://avatar.vercel.sh/Coffee Shop Conversations"
								alt="Coffee Shop Conversations"
								width={32}
								height={32}
								class="object-cover grayscale"
							/>
						</Item.Media>
						<Item.Content>
							<Item.Title class="line-clamp-1">
								Coffee Shop Conversations -
								<span class="text-muted-foreground">Urban Stories</span>
							</Item.Title>
							<Item.Description>The Morning Brew</Item.Description>
						</Item.Content>
						<Item.Content class="flex-none text-center">
							<Item.Description>4:05</Item.Description>
						</Item.Content>
					</a>
				{/snippet}
			</Item.Root>
			<Item.Root variant="outline" role="listitem">
				{#snippet child({ props })}
					<a href="##" {...props}>
						<Item.Media variant="image">
							<img
								src="https://avatar.vercel.sh/Digital Rain"
								alt="Digital Rain"
								width={32}
								height={32}
								class="object-cover grayscale"
							/>
						</Item.Media>
						<Item.Content>
							<Item.Title class="line-clamp-1">
								Digital Rain -
								<span class="text-muted-foreground">Binary Beats</span>
							</Item.Title>
							<Item.Description>Cyber Symphony</Item.Description>
						</Item.Content>
						<Item.Content class="flex-none text-center">
							<Item.Description>3:30</Item.Description>
						</Item.Content>
					</a>
				{/snippet}
			</Item.Root>
		</Item.Group>
	</div>
</Story>

<!-- Use `Item.Group` to group related items together. -->
<Story name="Group" asChild>
	<Item.Group class="max-w-sm">
		<Item.Root variant="outline">
			<Item.Media>
				<Avatar.Root>
					<Avatar.Image src="https://github.com/shadcn.png" class="grayscale" />
					<Avatar.Fallback>s</Avatar.Fallback>
				</Avatar.Root>
			</Item.Media>
			<Item.Content class="gap-1">
				<Item.Title>shadcn</Item.Title>
				<Item.Description>shadcn@vercel.com</Item.Description>
			</Item.Content>
			<Item.Actions>
				<Button variant="ghost" size="icon" class="rounded-full">
					<Plus />
				</Button>
			</Item.Actions>
		</Item.Root>
		<Item.Root variant="outline">
			<Item.Media>
				<Avatar.Root>
					<Avatar.Image src="https://github.com/maxleiter.png" class="grayscale" />
					<Avatar.Fallback>m</Avatar.Fallback>
				</Avatar.Root>
			</Item.Media>
			<Item.Content class="gap-1">
				<Item.Title>maxleiter</Item.Title>
				<Item.Description>maxleiter@vercel.com</Item.Description>
			</Item.Content>
			<Item.Actions>
				<Button variant="ghost" size="icon" class="rounded-full">
					<Plus />
				</Button>
			</Item.Actions>
		</Item.Root>
		<Item.Root variant="outline">
			<Item.Media>
				<Avatar.Root>
					<Avatar.Image src="https://github.com/evilrabbit.png" class="grayscale" />
					<Avatar.Fallback>e</Avatar.Fallback>
				</Avatar.Root>
			</Item.Media>
			<Item.Content class="gap-1">
				<Item.Title>evilrabbit</Item.Title>
				<Item.Description>evilrabbit@vercel.com</Item.Description>
			</Item.Content>
			<Item.Actions>
				<Button variant="ghost" size="icon" class="rounded-full">
					<Plus />
				</Button>
			</Item.Actions>
		</Item.Root>
	</Item.Group>
</Story>

<!-- Use `Item.Header` to add a header above the item content. -->
<Story name="Header" asChild>
	<div class="flex w-full max-w-xl flex-col gap-6">
		<Item.Group class="grid grid-cols-3 gap-4">
			<Item.Root variant="outline">
				<Item.Header>
					<img
						src="https://images.unsplash.com/photo-1650804068570-7fb2e3dbf888?q=80&w=640&auto=format&fit=crop"
						alt="v0-1.5-sm"
						width={128}
						height={128}
						class="aspect-square w-full rounded-sm object-cover"
					/>
				</Item.Header>
				<Item.Content>
					<Item.Title>v0-1.5-sm</Item.Title>
					<Item.Description>Everyday tasks and UI generation.</Item.Description>
				</Item.Content>
			</Item.Root>
			<Item.Root variant="outline">
				<Item.Header>
					<img
						src="https://images.unsplash.com/photo-1610280777472-54133d004c8c?q=80&w=640&auto=format&fit=crop"
						alt="v0-1.5-lg"
						width={128}
						height={128}
						class="aspect-square w-full rounded-sm object-cover"
					/>
				</Item.Header>
				<Item.Content>
					<Item.Title>v0-1.5-lg</Item.Title>
					<Item.Description>Advanced thinking or reasoning.</Item.Description>
				</Item.Content>
			</Item.Root>
			<Item.Root variant="outline">
				<Item.Header>
					<img
						src="https://images.unsplash.com/photo-1602146057681-08560aee8cde?q=80&w=640&auto=format&fit=crop"
						alt="v0-2.0-mini"
						width={128}
						height={128}
						class="aspect-square w-full rounded-sm object-cover"
					/>
				</Item.Header>
				<Item.Content>
					<Item.Title>v0-2.0-mini</Item.Title>
					<Item.Description>Open Source model for everyone.</Item.Description>
				</Item.Content>
			</Item.Root>
		</Item.Group>
	</div>
</Story>

<!-- Use the `child` snippet to render the item as a link. The hover and focus states will be applied to the anchor element. -->
<Story name="Link" asChild>
	<div class="flex w-full max-w-md flex-col gap-4">
		<Item.Root>
			{#snippet child({ props })}
				<a href="##" {...props}>
					<Item.Content>
						<Item.Title>Visit our documentation</Item.Title>
						<Item.Description>Learn how to get started with our components.</Item.Description>
					</Item.Content>
					<Item.Actions>
						<ChevronRightIcon class="size-4" />
					</Item.Actions>
				</a>
			{/snippet}
		</Item.Root>
		<Item.Root variant="outline">
			{#snippet child({ props })}
				<a href="##" target="_blank" rel="noopener noreferrer" {...props}>
					<Item.Content>
						<Item.Title>External resource</Item.Title>
						<Item.Description>Opens in a new tab with security attributes.</Item.Description>
					</Item.Content>
					<Item.Actions>
						<ExternalLinkIcon class="size-4" />
					</Item.Actions>
				</a>
			{/snippet}
		</Item.Root>
	</div>
</Story>

<Story name="Dropdown" asChild>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="outline">
					Select <ChevronDown />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content class="w-auto" align="end">
			<DropdownMenu.Group>
				<DropdownMenu.Item>
					<Item.Root size="xs" class="w-full p-2">
						<Item.Media>
							<Avatar.Root class="size-[--spacing(6.5)]">
								<Avatar.Image src="https://github.com/shadcn.png" class="grayscale" />
								<Avatar.Fallback>s</Avatar.Fallback>
							</Avatar.Root>
						</Item.Media>
						<Item.Content class="gap-0">
							<Item.Title>shadcn</Item.Title>
							<Item.Description class="leading-none">shadcn@vercel.com</Item.Description>
						</Item.Content>
					</Item.Root>
				</DropdownMenu.Item>
				<DropdownMenu.Item>
					<Item.Root size="xs" class="w-full p-2">
						<Item.Media>
							<Avatar.Root class="size-[--spacing(6.5)]">
								<Avatar.Image src="https://github.com/maxleiter.png" class="grayscale" />
								<Avatar.Fallback>m</Avatar.Fallback>
							</Avatar.Root>
						</Item.Media>
						<Item.Content class="gap-0">
							<Item.Title>maxleiter</Item.Title>
							<Item.Description class="leading-none">maxleiter@vercel.com</Item.Description>
						</Item.Content>
					</Item.Root>
				</DropdownMenu.Item>
				<DropdownMenu.Item>
					<Item.Root size="xs" class="w-full p-2">
						<Item.Media>
							<Avatar.Root class="size-[--spacing(6.5)]">
								<Avatar.Image src="https://github.com/evilrabbit.png" class="grayscale" />
								<Avatar.Fallback>e</Avatar.Fallback>
							</Avatar.Root>
						</Item.Media>
						<Item.Content class="gap-0">
							<Item.Title>evilrabbit</Item.Title>
							<Item.Description class="leading-none">evilrabbit@vercel.com</Item.Description>
						</Item.Content>
					</Item.Root>
				</DropdownMenu.Item>
			</DropdownMenu.Group>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</Story>
