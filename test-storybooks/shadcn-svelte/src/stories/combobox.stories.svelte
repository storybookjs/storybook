<script module lang="ts">
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import { tick } from "svelte";
	import * as Command from "$lib/components/ui/command/index.js";
	import * as Popover from "$lib/components/ui/popover/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Item from "$lib/components/ui/item/index.js";
	import preview from "../../.storybook/preview";

	/** Autocomplete input with a list of suggestions. */
	const { Story } = preview.meta({
		title: "Components/Combobox",
	});
</script>

<script lang="ts">
	let open = $state(false);
	let value = $state("");
	let triggerRef = $state<HTMLButtonElement>(null!);

	// We want to refocus the trigger button when the user selects
	// an item from the list so users can continue navigating the
	// rest of the form with the keyboard.
	function closeAndFocusTrigger() {
		open = false;
		tick().then(() => {
			triggerRef.focus();
		});
	}

	let openBasic = $state(false);
	let valueBasic = $state("");
	let triggerRefBasic = $state<HTMLButtonElement>(null!);

	// We want to refocus the trigger button when the user selects
	// an item from the list so users can continue navigating the
	// rest of the form with the keyboard.
	function closeAndFocusTriggerBasic() {
		openBasic = false;
		tick().then(() => {
			triggerRefBasic.focus();
		});
	}

	const timezones = [
		{
			value: "Americas",
			items: [
				"(GMT-5) New York",
				"(GMT-8) Los Angeles",
				"(GMT-6) Chicago",
				"(GMT-5) Toronto",
				"(GMT-8) Vancouver",
				"(GMT-3) São Paulo",
			],
		},
		{
			value: "Europe",
			items: [
				"(GMT+0) London",
				"(GMT+1) Paris",
				"(GMT+1) Berlin",
				"(GMT+1) Rome",
				"(GMT+1) Madrid",
				"(GMT+1) Amsterdam",
			],
		},
		{
			value: "Asia/Pacific",
			items: [
				"(GMT+9) Tokyo",
				"(GMT+8) Shanghai",
				"(GMT+8) Singapore",
				"(GMT+4) Dubai",
				"(GMT+11) Sydney",
				"(GMT+9) Seoul",
			],
		},
	];

	let openGroups = $state(false);
	let valueGroups = $state("");
	let triggerRefGroups = $state<HTMLButtonElement>(null!);

	// We want to refocus the trigger button when the user selects
	// an item from the list so users can continue navigating the
	// rest of the form with the keyboard.
	function closeAndFocusTriggerGroups() {
		openGroups = false;
		tick().then(() => {
			triggerRefGroups.focus();
		});
	}

	const countries = [
		{ code: "", value: "", continent: "", label: "Select country" },
		{ code: "ar", value: "argentina", label: "Argentina", continent: "South America" },
		{ code: "au", value: "australia", label: "Australia", continent: "Oceania" },
		{ code: "br", value: "brazil", label: "Brazil", continent: "South America" },
		{ code: "ca", value: "canada", label: "Canada", continent: "North America" },
		{ code: "cn", value: "china", label: "China", continent: "Asia" },
		{ code: "co", value: "colombia", label: "Colombia", continent: "South America" },
		{ code: "eg", value: "egypt", label: "Egypt", continent: "Africa" },
		{ code: "fr", value: "france", label: "France", continent: "Europe" },
		{ code: "de", value: "germany", label: "Germany", continent: "Europe" },
		{ code: "it", value: "italy", label: "Italy", continent: "Europe" },
		{ code: "jp", value: "japan", label: "Japan", continent: "Asia" },
		{ code: "ke", value: "kenya", label: "Kenya", continent: "Africa" },
		{ code: "mx", value: "mexico", label: "Mexico", continent: "North America" },
		{ code: "nz", value: "new-zealand", label: "New Zealand", continent: "Oceania" },
		{ code: "ng", value: "nigeria", label: "Nigeria", continent: "Africa" },
		{ code: "za", value: "south-africa", label: "South Africa", continent: "Africa" },
		{ code: "kr", value: "south-korea", label: "South Korea", continent: "Asia" },
		{ code: "gb", value: "united-kingdom", label: "United Kingdom", continent: "Europe" },
		{ code: "us", value: "united-states", label: "United States", continent: "North America" },
	];

	const items = countries.filter((country) => country.code !== "");

	let openCustomItems = $state(false);
	let valueCustomItems = $state("");
	let triggerRefCustomItems = $state<HTMLButtonElement>(null!);

	// We want to refocus the trigger button when the user selects
	// an item from the list so users can continue navigating the
	// rest of the form with the keyboard.
	function closeAndFocusTriggerCustomItems() {
		openCustomItems = false;
		tick().then(() => {
			triggerRefCustomItems.focus();
		});
	}

	let openInvalid = $state(false);
	let valueInvalid = $state("");
	let triggerRefInvalid = $state<HTMLButtonElement>(null!);

	// We want to refocus the trigger button when the user selects
	// an item from the list so users can continue navigating the
	// rest of the form with the keyboard.
	function closeAndFocusTriggerInvalid() {
		openInvalid = false;
		tick().then(() => {
			triggerRefInvalid.focus();
		});
	}

	let openDisabled = $state(false);
	let valueDisabled = $state("");
	let triggerRefDisabled = $state<HTMLButtonElement>(null!);

	// We want to refocus the trigger button when the user selects
	// an item from the list so users can continue navigating the
	// rest of the form with the keyboard.
	function closeAndFocusTriggerDisabled() {
		openDisabled = false;
		tick().then(() => {
			triggerRefDisabled.focus();
		});
	}

	const countriesPopup = [
		{ code: "", value: "", continent: "", label: "Select country" },
		{ code: "ar", value: "argentina", label: "Argentina", continent: "South America" },
		{ code: "au", value: "australia", label: "Australia", continent: "Oceania" },
		{ code: "br", value: "brazil", label: "Brazil", continent: "South America" },
		{ code: "ca", value: "canada", label: "Canada", continent: "North America" },
		{ code: "cn", value: "china", label: "China", continent: "Asia" },
		{ code: "co", value: "colombia", label: "Colombia", continent: "South America" },
		{ code: "eg", value: "egypt", label: "Egypt", continent: "Africa" },
		{ code: "fr", value: "france", label: "France", continent: "Europe" },
		{ code: "de", value: "germany", label: "Germany", continent: "Europe" },
		{ code: "it", value: "italy", label: "Italy", continent: "Europe" },
		{ code: "jp", value: "japan", label: "Japan", continent: "Asia" },
		{ code: "ke", value: "kenya", label: "Kenya", continent: "Africa" },
		{ code: "mx", value: "mexico", label: "Mexico", continent: "North America" },
		{ code: "nz", value: "new-zealand", label: "New Zealand", continent: "Oceania" },
		{ code: "ng", value: "nigeria", label: "Nigeria", continent: "Africa" },
		{ code: "za", value: "south-africa", label: "South Africa", continent: "Africa" },
		{ code: "kr", value: "south-korea", label: "South Korea", continent: "Asia" },
		{ code: "gb", value: "united-kingdom", label: "United Kingdom", continent: "Europe" },
		{ code: "us", value: "united-states", label: "United States", continent: "North America" },
	];

	let openPopup = $state(false);
	let valuePopup = $state(countriesPopup[0].label);
	let triggerRefPopup = $state<HTMLButtonElement>(null!);

	// We want to refocus the trigger button when the user selects
	// an item from the list so users can continue navigating the
	// rest of the form with the keyboard.
	function closeAndFocusTriggerPopup() {
		openPopup = false;
		tick().then(() => {
			triggerRefPopup.focus();
		});
	}
</script>

<Story name="Demo" asChild>
	<Popover.Root bind:open>
		<Popover.Trigger bind:ref={triggerRef}>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					class="w-[200px] justify-between font-normal"
					role="combobox"
					aria-expanded={open}
				>
					{value || "Select a framework"}
					<ChevronDownIcon class="text-muted-foreground" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-[200px] p-0">
			<Command.Root>
				<Command.Input placeholder="Search framework..." />
				<Command.List>
					<Command.Empty>No items found.</Command.Empty>
					<Command.Group>
						<Command.Item
							value="Next.js"
							data-checked={value === "Next.js"}
							onSelect={() => {
								value = "Next.js";
								closeAndFocusTrigger();
							}}
						>
							Next.js
						</Command.Item>
						<Command.Item
							value="SvelteKit"
							data-checked={value === "SvelteKit"}
							onSelect={() => {
								value = "SvelteKit";
								closeAndFocusTrigger();
							}}
						>
							SvelteKit
						</Command.Item>
						<Command.Item
							value="Nuxt.js"
							data-checked={value === "Nuxt.js"}
							onSelect={() => {
								value = "Nuxt.js";
								closeAndFocusTrigger();
							}}
						>
							Nuxt.js
						</Command.Item>
						<Command.Item
							value="Remix"
							data-checked={value === "Remix"}
							onSelect={() => {
								value = "Remix";
								closeAndFocusTrigger();
							}}
						>
							Remix
						</Command.Item>
						<Command.Item
							value="Astro"
							data-checked={value === "Astro"}
							onSelect={() => {
								value = "Astro";
								closeAndFocusTrigger();
							}}
						>
							Astro
						</Command.Item>
					</Command.Group>
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- A simple combobox with a list of frameworks. -->
<Story name="Basic" asChild>
	<Popover.Root bind:open={openBasic}>
		<Popover.Trigger bind:ref={triggerRefBasic}>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					class="w-[200px] justify-between font-normal"
					role="combobox"
					aria-expanded={openBasic}
				>
					{valueBasic || "Select a framework"}
					<ChevronDownIcon class="text-muted-foreground" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-[200px] p-0">
			<Command.Root>
				<Command.Input placeholder="Search framework..." />
				<Command.List>
					<Command.Empty>No items found.</Command.Empty>
					<Command.Group>
						<Command.Item
							value="Next.js"
							data-checked={valueBasic === "Next.js"}
							onSelect={() => {
								valueBasic = "Next.js";
								closeAndFocusTriggerBasic();
							}}
						>
							Next.js
						</Command.Item>
						<Command.Item
							value="SvelteKit"
							data-checked={valueBasic === "SvelteKit"}
							onSelect={() => {
								valueBasic = "SvelteKit";
								closeAndFocusTriggerBasic();
							}}
						>
							SvelteKit
						</Command.Item>
						<Command.Item
							value="Nuxt.js"
							data-checked={valueBasic === "Nuxt.js"}
							onSelect={() => {
								valueBasic = "Nuxt.js";
								closeAndFocusTriggerBasic();
							}}
						>
							Nuxt.js
						</Command.Item>
						<Command.Item
							value="Remix"
							data-checked={valueBasic === "Remix"}
							onSelect={() => {
								valueBasic = "Remix";
								closeAndFocusTriggerBasic();
							}}
						>
							Remix
						</Command.Item>
						<Command.Item
							value="Astro"
							data-checked={valueBasic === "Astro"}
							onSelect={() => {
								valueBasic = "Astro";
								closeAndFocusTriggerBasic();
							}}
						>
							Astro
						</Command.Item>
					</Command.Group>
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- Use `<Command.Group />` and `<Command.Separator />` to group items. -->
<Story name="Groups" asChild>
	<Popover.Root bind:open={openGroups}>
		<Popover.Trigger bind:ref={triggerRefGroups}>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					class="w-60 justify-between font-normal"
					role="combobox"
					aria-expanded={openGroups}
				>
					{valueGroups || "Select a timezone"}
					<ChevronDownIcon class="text-muted-foreground" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-60 p-0">
			<Command.Root>
				<Command.Input placeholder="Search timezone..." />
				<Command.List>
					<Command.Empty>No timezones found.</Command.Empty>
					{#each timezones as group, index (group.value)}
						<Command.Group heading={group.value}>
							{#each group.items as item (item)}
								<Command.Item
									value={item}
									data-checked={valueGroups === item}
									onSelect={() => {
										valueGroups = item;
										closeAndFocusTriggerGroups();
									}}
								>
									{item}
								</Command.Item>
							{/each}
						</Command.Group>
						{#if index < timezones.length - 1}
							<Command.Separator />
						{/if}
					{/each}
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- You can render a custom component inside `<Command.Item />`. -->
<Story name="Custom Items" asChild>
	<Popover.Root bind:open={openCustomItems}>
		<Popover.Trigger bind:ref={triggerRefCustomItems}>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					class="w-[200px] justify-between font-normal"
					role="combobox"
					aria-expanded={openCustomItems}
				>
					{items.find((country) => country.value === valueCustomItems)?.label || "Select country"}
					<ChevronDownIcon class="text-muted-foreground" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-[200px] p-0">
			<Command.Root>
				<Command.Input placeholder="Search countries..." />
				<Command.List>
					<Command.Empty>No countries found.</Command.Empty>
					<Command.Group>
						{#each items as country (country.code)}
							<Command.Item
								value={country.label}
								data-checked={valueCustomItems === country.value}
								onSelect={() => {
									valueCustomItems = country.value;
									closeAndFocusTriggerCustomItems();
								}}
							>
								<Item.Root size="xs" class="p-0">
									<Item.Content>
										<Item.Title class="whitespace-nowrap">{country.label}</Item.Title>
										<Item.Description>
											{country.continent} ({country.code})
										</Item.Description>
									</Item.Content>
								</Item.Root>
							</Command.Item>
						{/each}
					</Command.Group>
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- Use the `aria-invalid` prop to make the combobox invalid. -->
<Story name="Invalid" asChild>
	<Popover.Root bind:open={openInvalid}>
		<Popover.Trigger bind:ref={triggerRefInvalid}>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					class="w-[200px] justify-between font-normal"
					role="combobox"
					aria-expanded={openInvalid}
					aria-invalid="true"
				>
					{valueInvalid || "Select a framework"}
					<ChevronDownIcon class="text-muted-foreground" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-[200px] p-0">
			<Command.Root>
				<Command.Input placeholder="Search framework..." />
				<Command.List>
					<Command.Empty>No items found.</Command.Empty>
					<Command.Group>
						<Command.Item
							value="Next.js"
							data-checked={valueInvalid === "Next.js"}
							onSelect={() => {
								valueInvalid = "Next.js";
								closeAndFocusTriggerInvalid();
							}}
						>
							Next.js
						</Command.Item>
						<Command.Item
							value="SvelteKit"
							data-checked={valueInvalid === "SvelteKit"}
							onSelect={() => {
								valueInvalid = "SvelteKit";
								closeAndFocusTriggerInvalid();
							}}
						>
							SvelteKit
						</Command.Item>
						<Command.Item
							value="Nuxt.js"
							data-checked={valueInvalid === "Nuxt.js"}
							onSelect={() => {
								valueInvalid = "Nuxt.js";
								closeAndFocusTriggerInvalid();
							}}
						>
							Nuxt.js
						</Command.Item>
						<Command.Item
							value="Remix"
							data-checked={valueInvalid === "Remix"}
							onSelect={() => {
								valueInvalid = "Remix";
								closeAndFocusTriggerInvalid();
							}}
						>
							Remix
						</Command.Item>
						<Command.Item
							value="Astro"
							data-checked={valueInvalid === "Astro"}
							onSelect={() => {
								valueInvalid = "Astro";
								closeAndFocusTriggerInvalid();
							}}
						>
							Astro
						</Command.Item>
					</Command.Group>
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- Use the `disabled` prop to disable the combobox. -->
<Story name="Disabled" asChild>
	<Popover.Root bind:open={openDisabled}>
		<Popover.Trigger bind:ref={triggerRefDisabled} disabled>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					class="w-[200px] justify-between font-normal"
					role="combobox"
					aria-expanded={openDisabled}
				>
					{valueDisabled || "Select a framework"}
					<ChevronDownIcon class="text-muted-foreground" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-[200px] p-0">
			<Command.Root>
				<Command.Input placeholder="Search framework..." />
				<Command.List>
					<Command.Empty>No items found.</Command.Empty>
					<Command.Group>
						<Command.Item
							value="Next.js"
							data-checked={valueDisabled === "Next.js"}
							onSelect={() => {
								valueDisabled = "Next.js";
								closeAndFocusTriggerDisabled();
							}}
						>
							Next.js
						</Command.Item>
						<Command.Item
							value="SvelteKit"
							data-checked={valueDisabled === "SvelteKit"}
							onSelect={() => {
								valueDisabled = "SvelteKit";
								closeAndFocusTriggerDisabled();
							}}
						>
							SvelteKit
						</Command.Item>
						<Command.Item
							value="Nuxt.js"
							data-checked={valueDisabled === "Nuxt.js"}
							onSelect={() => {
								valueDisabled = "Nuxt.js";
								closeAndFocusTriggerDisabled();
							}}
						>
							Nuxt.js
						</Command.Item>
						<Command.Item
							value="Remix"
							data-checked={valueDisabled === "Remix"}
							onSelect={() => {
								valueDisabled = "Remix";
								closeAndFocusTriggerDisabled();
							}}
						>
							Remix
						</Command.Item>
						<Command.Item
							value="Astro"
							data-checked={valueDisabled === "Astro"}
							onSelect={() => {
								valueDisabled = "Astro";
								closeAndFocusTriggerDisabled();
							}}
						>
							Astro
						</Command.Item>
					</Command.Group>
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- You can trigger the combobox from a button or any other component by using the `child` snippet on `<Popover.Trigger />`. Place the `<Command.Input />` inside the `<Popover.Content />`. -->
<Story name="Popup" asChild>
	<Popover.Root bind:open={openPopup}>
		<Popover.Trigger bind:ref={triggerRefPopup}>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					class="w-64 justify-between font-normal"
					role="combobox"
					aria-expanded={openPopup}
				>
					{valuePopup}
					<ChevronDownIcon class="text-muted-foreground" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-64 p-0">
			<Command.Root>
				<Command.Input placeholder="Search" />
				<Command.List>
					<Command.Empty>No items found.</Command.Empty>
					<Command.Group>
						{#each countriesPopup as country (country.code)}
							<Command.Item
								value={country.label}
								data-checked={valuePopup === country.label}
								onSelect={() => {
									valuePopup = country.label;
									closeAndFocusTriggerPopup();
								}}
							>
								{country.label}
							</Command.Item>
						{/each}
					</Command.Group>
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Root>
</Story>
