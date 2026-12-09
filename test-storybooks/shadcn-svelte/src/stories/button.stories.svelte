<script module lang="ts">
	import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
	import { Button } from "$lib/components/ui/button/index.js";
	import ArrowUpRightIcon from "@lucide/svelte/icons/arrow-up-right";
	import CircleFadingArrowUpIcon from "@lucide/svelte/icons/circle-fading-arrow-up";
	import IconGitBranch from "@tabler/icons-svelte/icons/git-branch";
	import IconGitFork from "@tabler/icons-svelte/icons/git-fork";
	import { Spinner } from "$lib/components/ui/spinner/index.js";
	import Archive from "@lucide/svelte/icons/archive";
	import ArrowLeft from "@lucide/svelte/icons/arrow-left";
	import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
	import Clock from "@lucide/svelte/icons/clock";
	import ListFilter from "@lucide/svelte/icons/list-filter";
	import MailCheck from "@lucide/svelte/icons/mail-check";
	import MoreHorizontal from "@lucide/svelte/icons/more-horizontal";
	import Tag from "@lucide/svelte/icons/tag";
	import Trash2 from "@lucide/svelte/icons/trash-2";
	import * as ButtonGroup from "$lib/components/ui/button-group/index.js";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
	import preview from "../../.storybook/preview";

	/** Displays a button or a component that looks like a button. */
	const { Story } = preview.meta({
		title: "Components/Button",
		component: Button,
	});
</script>

<script lang="ts">
	let label = $state("personal");
</script>

<Story name="Demo" asChild>
	<div class="flex flex-wrap items-center gap-2 md:flex-row">
		<Button variant="outline">Button</Button>
		<Button variant="outline" size="icon" aria-label="Submit">
			<ArrowUpIcon />
		</Button>
	</div>
</Story>

<!-- Use the `size` prop to change the size of the button. -->
<Story name="Size" asChild>
	<div class="flex flex-col items-start gap-8 sm:flex-row">
		<div class="flex items-start gap-2">
			<Button size="xs" variant="outline">Extra Small</Button>
			<Button size="icon-xs" aria-label="Submit" variant="outline">
				<ArrowUpRightIcon />
			</Button>
		</div>
		<div class="flex items-start gap-2">
			<Button size="sm" variant="outline">Small</Button>
			<Button size="icon-sm" aria-label="Submit" variant="outline">
				<ArrowUpRightIcon />
			</Button>
		</div>
		<div class="flex items-start gap-2">
			<Button variant="outline">Default</Button>
			<Button size="icon" aria-label="Submit" variant="outline">
				<ArrowUpRightIcon />
			</Button>
		</div>
		<div class="flex items-start gap-2">
			<Button variant="outline" size="lg">Large</Button>
			<Button size="icon-lg" aria-label="Submit" variant="outline">
				<ArrowUpRightIcon />
			</Button>
		</div>
	</div>
</Story>

<Story name="Default" asChild>
	<Button>Button</Button>
</Story>

<Story name="Outline" asChild>
	<Button variant="outline">Outline</Button>
</Story>

<Story name="Secondary" asChild>
	<Button variant="secondary">Secondary</Button>
</Story>

<Story name="Ghost" asChild>
	<Button variant="ghost">Ghost</Button>
</Story>

<Story name="Destructive" asChild>
	<Button variant="destructive">Destructive</Button>
</Story>

<Story name="Link" asChild>
	<Button variant="link">Link</Button>
</Story>

<Story name="Icon" asChild>
	<Button variant="outline" size="icon" aria-label="Submit">
		<CircleFadingArrowUpIcon />
	</Button>
</Story>

<!-- Remember to add the `data-icon="inline-start"` or `data-icon="inline-end"` attribute to the icon for the correct spacing. -->
<Story name="With Icon" asChild>
	<div class="flex gap-2">
		<Button variant="outline">
			<IconGitBranch data-icon="inline-start" /> New Branch
		</Button>
		<Button variant="outline">
			Fork
			<IconGitFork data-icon="inline-end" />
		</Button>
	</div>
</Story>

<!-- Use the `rounded-full` class to make the button rounded. -->
<Story name="Rounded" asChild>
	<div class="flex gap-2">
		<Button class="rounded-full">Get Started</Button>
		<Button variant="outline" size="icon" class="rounded-full">
			<ArrowUpIcon />
		</Button>
	</div>
</Story>

<!-- Render a `<Spinner />` component inside the button to show a loading state. Remember to add the `data-icon="inline-start"` or `data-icon="inline-end"` attribute to the spinner for the correct spacing. -->
<Story name="Spinner" asChild>
	<div class="flex gap-2">
		<Button variant="outline" disabled>
			<Spinner data-icon="inline-start" />
			Generating
		</Button>
		<Button variant="secondary" disabled>
			Downloading
			<Spinner data-icon="inline-end" />
		</Button>
	</div>
</Story>

<!-- To create a button group, use the `ButtonGroup` component. See the [Button Group](/docs/components/button-group) documentation for more details. -->
<Story name="Button Group" asChild>
	<ButtonGroup.Root>
		<ButtonGroup.Root class="hidden sm:flex">
			<Button variant="outline" size="icon" aria-label="Go Back">
				<ArrowLeft />
			</Button>
		</ButtonGroup.Root>
		<ButtonGroup.Root>
			<Button variant="outline">Archive</Button>
			<Button variant="outline">Report</Button>
		</ButtonGroup.Root>
		<ButtonGroup.Root>
			<Button variant="outline">Snooze</Button>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="outline" size="icon" aria-label="More Options">
							<MoreHorizontal />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="w-40">
					<DropdownMenu.Group>
						<DropdownMenu.Item>
							<MailCheck />
							Mark as Read
						</DropdownMenu.Item>
						<DropdownMenu.Item>
							<Archive />
							Archive
						</DropdownMenu.Item>
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Item>
							<Clock />
							Snooze
						</DropdownMenu.Item>
						<DropdownMenu.Item>
							<CalendarPlus />
							Add to Calendar
						</DropdownMenu.Item>
						<DropdownMenu.Item>
							<ListFilter />
							Add to List
						</DropdownMenu.Item>
						<DropdownMenu.Sub>
							<DropdownMenu.SubTrigger>
								<Tag />
								Label As...
							</DropdownMenu.SubTrigger>
							<DropdownMenu.SubContent>
								<DropdownMenu.RadioGroup bind:value={label}>
									<DropdownMenu.RadioItem value="personal">Personal</DropdownMenu.RadioItem>
									<DropdownMenu.RadioItem value="work">Work</DropdownMenu.RadioItem>
									<DropdownMenu.RadioItem value="other">Other</DropdownMenu.RadioItem>
								</DropdownMenu.RadioGroup>
							</DropdownMenu.SubContent>
						</DropdownMenu.Sub>
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Item variant="destructive">
							<Trash2 />
							Trash
						</DropdownMenu.Item>
					</DropdownMenu.Group>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</ButtonGroup.Root>
	</ButtonGroup.Root>
</Story>

<!-- Pass an `href` prop to `<Button />` to render it as an `<a>` element that looks like a button. You can also use the `buttonVariants` helper to make any other element look like a button. -->
<Story name="As Link" asChild>
	<Button href="#" variant="secondary" size="sm">Login</Button>
</Story>
