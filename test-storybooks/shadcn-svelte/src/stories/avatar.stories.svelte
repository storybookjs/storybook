<script module lang="ts">
	import * as Avatar from "$lib/components/ui/avatar/index.js";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import preview from "../../.storybook/preview";

	/** An image element with a fallback for representing the user. */
	const { Story } = preview.meta({
		title: "Components/Avatar",
		component: Avatar.Root,
	});
</script>

<Story name="Demo" asChild>
	<div class="flex flex-row flex-wrap items-center gap-6 md:gap-12">
		<Avatar.Root>
			<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" class="grayscale" />
			<Avatar.Fallback>CN</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root>
			<Avatar.Image src="https://github.com/evilrabbit.png" alt="@evilrabbit" />
			<Avatar.Fallback>ER</Avatar.Fallback>
			<Avatar.Badge class="bg-green-600 dark:bg-green-800" />
		</Avatar.Root>
		<Avatar.Group class="grayscale">
			<Avatar.Root>
				<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
				<Avatar.Fallback>CN</Avatar.Fallback>
			</Avatar.Root>
			<Avatar.Root>
				<Avatar.Image src="https://github.com/maxleiter.png" alt="@maxleiter" />
				<Avatar.Fallback>LR</Avatar.Fallback>
			</Avatar.Root>
			<Avatar.Root>
				<Avatar.Image src="https://github.com/evilrabbit.png" alt="@evilrabbit" />
				<Avatar.Fallback>ER</Avatar.Fallback>
			</Avatar.Root>
			<Avatar.GroupCount>+3</Avatar.GroupCount>
		</Avatar.Group>
	</div>
</Story>

<!-- A basic avatar component with an image and a fallback. -->
<Story name="Basic" asChild>
	<Avatar.Root>
		<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" class="grayscale" />
		<Avatar.Fallback>CN</Avatar.Fallback>
	</Avatar.Root>
</Story>

<!-- Use the `Avatar.Badge` component to add a badge to the avatar. The badge is positioned at the bottom right of the avatar. -->
<Story name="Badge" asChild>
	<Avatar.Root>
		<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
		<Avatar.Fallback>CN</Avatar.Fallback>
		<Avatar.Badge class="bg-green-600 dark:bg-green-800" />
	</Avatar.Root>
</Story>

<!-- You can also use an icon inside `<Avatar.Badge>`. -->
<Story name="Badge with Icon" asChild>
	<Avatar.Root class="grayscale">
		<Avatar.Image src="https://github.com/pranathip.png" alt="@pranathip" />
		<Avatar.Fallback>PP</Avatar.Fallback>
		<Avatar.Badge>
			<PlusIcon />
		</Avatar.Badge>
	</Avatar.Root>
</Story>

<!-- Use the `Avatar.Group` component to add a group of avatars. -->
<Story name="Avatar Group" asChild>
	<Avatar.Group class="grayscale">
		<Avatar.Root>
			<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
			<Avatar.Fallback>CN</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root>
			<Avatar.Image src="https://github.com/maxleiter.png" alt="@maxleiter" />
			<Avatar.Fallback>LR</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root>
			<Avatar.Image src="https://github.com/evilrabbit.png" alt="@evilrabbit" />
			<Avatar.Fallback>ER</Avatar.Fallback>
		</Avatar.Root>
	</Avatar.Group>
</Story>

<!-- Use `<Avatar.GroupCount>` to add a count to the group. -->
<Story name="Avatar Group Count" asChild>
	<Avatar.Group class="grayscale">
		<Avatar.Root>
			<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
			<Avatar.Fallback>CN</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root>
			<Avatar.Image src="https://github.com/maxleiter.png" alt="@maxleiter" />
			<Avatar.Fallback>LR</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root>
			<Avatar.Image src="https://github.com/evilrabbit.png" alt="@evilrabbit" />
			<Avatar.Fallback>ER</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.GroupCount>+3</Avatar.GroupCount>
	</Avatar.Group>
</Story>

<!-- You can also use an icon inside `<Avatar.GroupCount>`. -->
<Story name="Avatar Group with Icon" asChild>
	<Avatar.Group class="grayscale">
		<Avatar.Root>
			<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
			<Avatar.Fallback>CN</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root>
			<Avatar.Image src="https://github.com/maxleiter.png" alt="@maxleiter" />
			<Avatar.Fallback>LR</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root>
			<Avatar.Image src="https://github.com/evilrabbit.png" alt="@evilrabbit" />
			<Avatar.Fallback>ER</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.GroupCount>
			<PlusIcon />
		</Avatar.GroupCount>
	</Avatar.Group>
</Story>

<!-- Use the `size` prop to change the size of the avatar. -->
<Story name="Sizes" asChild>
	<div class="flex flex-wrap items-center gap-2 grayscale">
		<Avatar.Root size="sm">
			<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
			<Avatar.Fallback>CN</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root>
			<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
			<Avatar.Fallback>CN</Avatar.Fallback>
		</Avatar.Root>
		<Avatar.Root size="lg">
			<Avatar.Image src="https://github.com/shadcn.png" alt="@shadcn" />
			<Avatar.Fallback>CN</Avatar.Fallback>
		</Avatar.Root>
	</div>
</Story>

<!-- You can use the `Avatar` component as a trigger for a dropdown menu. -->
<Story name="Dropdown" asChild>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="icon" class="rounded-full">
					<Avatar.Root>
						<Avatar.Image src="https://github.com/shadcn.png" alt="shadcn" />
						<Avatar.Fallback>CN</Avatar.Fallback>
					</Avatar.Root>
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content class="w-32">
			<DropdownMenu.Group>
				<DropdownMenu.Item>Profile</DropdownMenu.Item>
				<DropdownMenu.Item>Billing</DropdownMenu.Item>
				<DropdownMenu.Item>Settings</DropdownMenu.Item>
			</DropdownMenu.Group>
			<DropdownMenu.Separator />
			<DropdownMenu.Group>
				<DropdownMenu.Item variant="destructive">Log out</DropdownMenu.Item>
			</DropdownMenu.Group>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</Story>
