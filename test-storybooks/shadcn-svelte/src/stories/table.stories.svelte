<script module lang="ts">
	import * as Table from "$lib/components/ui/table/index.js";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import preview from "../../.storybook/preview";

	/** A responsive table component. */
	const { Story } = preview.meta({
		title: "Components/Table",
		component: Table.Root,
	});
</script>

<Story name="Demo" asChild>
	<Table.Root>
		<Table.Caption>A list of your recent invoices.</Table.Caption>
		<Table.Header>
			<Table.Row>
				<Table.Head class="w-[100px]">Invoice</Table.Head>
				<Table.Head>Status</Table.Head>
				<Table.Head>Method</Table.Head>
				<Table.Head class="text-end">Amount</Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			<Table.Row>
				<Table.Cell class="font-medium">INV001</Table.Cell>
				<Table.Cell>Paid</Table.Cell>
				<Table.Cell>Credit Card</Table.Cell>
				<Table.Cell class="text-end">$250.00</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">INV002</Table.Cell>
				<Table.Cell>Pending</Table.Cell>
				<Table.Cell>PayPal</Table.Cell>
				<Table.Cell class="text-end">$150.00</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">INV003</Table.Cell>
				<Table.Cell>Unpaid</Table.Cell>
				<Table.Cell>Bank Transfer</Table.Cell>
				<Table.Cell class="text-end">$350.00</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">INV004</Table.Cell>
				<Table.Cell>Paid</Table.Cell>
				<Table.Cell>Credit Card</Table.Cell>
				<Table.Cell class="text-end">$450.00</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">INV005</Table.Cell>
				<Table.Cell>Paid</Table.Cell>
				<Table.Cell>PayPal</Table.Cell>
				<Table.Cell class="text-end">$550.00</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">INV006</Table.Cell>
				<Table.Cell>Pending</Table.Cell>
				<Table.Cell>Bank Transfer</Table.Cell>
				<Table.Cell class="text-end">$200.00</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">INV007</Table.Cell>
				<Table.Cell>Unpaid</Table.Cell>
				<Table.Cell>Credit Card</Table.Cell>
				<Table.Cell class="text-end">$300.00</Table.Cell>
			</Table.Row>
		</Table.Body>
		<Table.Footer>
			<Table.Row>
				<Table.Cell colspan={3}>Total</Table.Cell>
				<Table.Cell class="text-end">$2,500.00</Table.Cell>
			</Table.Row>
		</Table.Footer>
	</Table.Root>
</Story>

<!-- Use the `<Table.Footer />` component to add a footer to the table. -->
<Story name="Footer" asChild>
	<Table.Root>
		<Table.Caption>A list of your recent invoices.</Table.Caption>
		<Table.Header>
			<Table.Row>
				<Table.Head class="w-[100px]">Invoice</Table.Head>
				<Table.Head>Status</Table.Head>
				<Table.Head>Method</Table.Head>
				<Table.Head class="text-right">Amount</Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			<Table.Row>
				<Table.Cell class="font-medium">INV001</Table.Cell>
				<Table.Cell>Paid</Table.Cell>
				<Table.Cell>Credit Card</Table.Cell>
				<Table.Cell class="text-right">$250.00</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">INV002</Table.Cell>
				<Table.Cell>Pending</Table.Cell>
				<Table.Cell>PayPal</Table.Cell>
				<Table.Cell class="text-right">$150.00</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">INV003</Table.Cell>
				<Table.Cell>Unpaid</Table.Cell>
				<Table.Cell>Bank Transfer</Table.Cell>
				<Table.Cell class="text-right">$350.00</Table.Cell>
			</Table.Row>
		</Table.Body>
		<Table.Footer>
			<Table.Row>
				<Table.Cell colspan={3}>Total</Table.Cell>
				<Table.Cell class="text-right">$2,500.00</Table.Cell>
			</Table.Row>
		</Table.Footer>
	</Table.Root>
</Story>

<!-- A table showing actions for each row using a `<DropdownMenu />` component. -->
<Story name="Actions" asChild>
	<Table.Root>
		<Table.Header>
			<Table.Row>
				<Table.Head>Product</Table.Head>
				<Table.Head>Price</Table.Head>
				<Table.Head class="text-right">Actions</Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			<Table.Row>
				<Table.Cell class="font-medium">Wireless Mouse</Table.Cell>
				<Table.Cell>$29.99</Table.Cell>
				<Table.Cell class="text-right">
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}
								<Button {...props} variant="ghost" size="icon" class="size-8">
									<EllipsisIcon />
									<span class="sr-only">Open menu</span>
								</Button>
							{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content align="end">
							<DropdownMenu.Item>Edit</DropdownMenu.Item>
							<DropdownMenu.Item>Duplicate</DropdownMenu.Item>
							<DropdownMenu.Separator />
							<DropdownMenu.Item variant="destructive">Delete</DropdownMenu.Item>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">Mechanical Keyboard</Table.Cell>
				<Table.Cell>$129.99</Table.Cell>
				<Table.Cell class="text-right">
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}
								<Button {...props} variant="ghost" size="icon" class="size-8">
									<EllipsisIcon />
									<span class="sr-only">Open menu</span>
								</Button>
							{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content align="end">
							<DropdownMenu.Item>Edit</DropdownMenu.Item>
							<DropdownMenu.Item>Duplicate</DropdownMenu.Item>
							<DropdownMenu.Separator />
							<DropdownMenu.Item variant="destructive">Delete</DropdownMenu.Item>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				</Table.Cell>
			</Table.Row>
			<Table.Row>
				<Table.Cell class="font-medium">USB-C Hub</Table.Cell>
				<Table.Cell>$49.99</Table.Cell>
				<Table.Cell class="text-right">
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}
								<Button {...props} variant="ghost" size="icon" class="size-8">
									<EllipsisIcon />
									<span class="sr-only">Open menu</span>
								</Button>
							{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content align="end">
							<DropdownMenu.Item>Edit</DropdownMenu.Item>
							<DropdownMenu.Item>Duplicate</DropdownMenu.Item>
							<DropdownMenu.Separator />
							<DropdownMenu.Item variant="destructive">Delete</DropdownMenu.Item>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				</Table.Cell>
			</Table.Row>
		</Table.Body>
	</Table.Root>
</Story>
