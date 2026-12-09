<script module lang="ts">
	import * as Pagination from "$lib/components/ui/pagination/index.js";
	import * as Field from "$lib/components/ui/field/index.js";
	import * as Select from "$lib/components/ui/select/index.js";
	import preview from "../../.storybook/preview";

	/** Pagination with page navigation, next and previous links. */
	const { Story } = preview.meta({
		title: "Components/Pagination",
		component: Pagination.Root,
	});
</script>

<script lang="ts">
	let perPage = $state("25");
</script>

<Story name="Demo" asChild>
	<Pagination.Root count={30} perPage={10} page={2}>
		{#snippet children({ pages, currentPage })}
			<Pagination.Content>
				<Pagination.Item>
					<Pagination.Previous />
				</Pagination.Item>
				{#each pages as page (page.key)}
					{#if page.type === "ellipsis"}
						<Pagination.Item>
							<Pagination.Ellipsis />
						</Pagination.Item>
					{:else}
						<Pagination.Item>
							<Pagination.Link {page} isActive={currentPage === page.value}>
								{page.value}
							</Pagination.Link>
						</Pagination.Item>
					{/if}
				{/each}
				<Pagination.Item>
					<Pagination.Ellipsis />
				</Pagination.Item>
				<Pagination.Item>
					<Pagination.Next />
				</Pagination.Item>
			</Pagination.Content>
		{/snippet}
	</Pagination.Root>
</Story>

<!-- A simple pagination with only page numbers. -->
<Story name="Simple" asChild>
	<Pagination.Root count={50} perPage={10} page={2}>
		{#snippet children({ pages, currentPage })}
			<Pagination.Content>
				{#each pages as page (page.key)}
					{#if page.type === "page"}
						<Pagination.Item>
							<Pagination.Link {page} isActive={currentPage === page.value}>
								{page.value}
							</Pagination.Link>
						</Pagination.Item>
					{/if}
				{/each}
			</Pagination.Content>
		{/snippet}
	</Pagination.Root>
</Story>

<!-- Use just the previous and next buttons without page numbers. This is useful for data tables with a rows per page selector. -->
<Story name="Icons Only" asChild>
	<div class="flex items-center justify-between gap-4">
		<Field.Field orientation="horizontal" class="w-fit">
			<Field.Label for="select-rows-per-page">Rows per page</Field.Label>
			<Select.Root type="single" bind:value={perPage}>
				<Select.Trigger class="w-20" id="select-rows-per-page">
					<Select.Value />
				</Select.Trigger>
				<Select.Content align="start">
					<Select.Group>
						<Select.Item value="10" label="10">10</Select.Item>
						<Select.Item value="25" label="25">25</Select.Item>
						<Select.Item value="50" label="50">50</Select.Item>
						<Select.Item value="100" label="100">100</Select.Item>
					</Select.Group>
				</Select.Content>
			</Select.Root>
		</Field.Field>
		<Pagination.Root count={100} perPage={Number(perPage)} class="mx-0 w-auto">
			<Pagination.Content>
				<Pagination.Item>
					<Pagination.Previous />
				</Pagination.Item>
				<Pagination.Item>
					<Pagination.Next />
				</Pagination.Item>
			</Pagination.Content>
		</Pagination.Root>
	</div>
</Story>
